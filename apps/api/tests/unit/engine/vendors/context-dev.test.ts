import { httpStatus } from "@huglead/shared/constants";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import type { ProviderUsageInput } from "../../../../src/engine/usage.js";
import {
  type ContextDevRequest,
  contextDevClient,
} from "../../../../src/engine/vendors/context-dev.js";
import { answerFetch, installFetchRoutes, routeFetch } from "../../../helpers/fetch-routes.js";

interface MockEnv {
  CONTEXT_DEV_API_KEY: string | undefined;
}

const { mockEnv } = vi.hoisted(() => {
  const env: MockEnv = { CONTEXT_DEV_API_KEY: undefined };
  return { mockEnv: env };
});

vi.mock("../../../../src/env.js", () => ({ env: mockEnv }));

const SEARCH_URL = "https://api.context.dev/v1/search";
const MONITOR_URL = "https://api.context.dev/v1/monitors/mon_1";

const SearchAnswerSchema = z.object({ results: z.array(z.object({ title: z.string() })) });

const search: ContextDevRequest<z.infer<typeof SearchAnswerSchema>> = {
  operation: "search",
  method: "POST",
  path: "/search",
  body: { query: "looking for a crm" },
  schema: SearchAnswerSchema,
};

const found = { results: [{ title: "Which CRM fits a two-person team?" }] };

const usage: ProviderUsageInput[] = [];
const client = contextDevClient(async (row) => {
  usage.push(row);
});

beforeEach(() => {
  usage.length = 0;
  mockEnv.CONTEXT_DEV_API_KEY = "context-test-key";
  installFetchRoutes();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("contextDevClient", () => {
  it("sends the request with the key and returns the validated answer", async () => {
    const requests = answerFetch(SEARCH_URL, () => Response.json({ ...found, extra: true }));

    await expect(client.request(search)).resolves.toEqual(found);

    expect(requests).toHaveLength(1);
    expect(requests[0]?.method).toBe("POST");
    expect(requests[0]?.headers.get("authorization")).toBe("Bearer context-test-key");
    expect(requests[0]?.headers.get("content-type")).toBe("application/json");
    await expect(requests[0]?.json()).resolves.toEqual({ query: "looking for a crm" });
  });

  it("hands an answer without a body to the schema as undefined", async () => {
    const requests = answerFetch(
      MONITOR_URL,
      () => new Response(null, { status: httpStatus.NO_CONTENT }),
    );

    await expect(
      client.request({
        operation: "monitors.delete",
        method: "DELETE",
        path: "/monitors/mon_1",
        schema: z.undefined(),
      }),
    ).resolves.toBeUndefined();

    expect(requests[0]?.method).toBe("DELETE");
    expect(requests[0]?.body).toBeNull();
  });

  it.each([
    { from: "the header", header: "3", consumed: 9, credits: 3 },
    { from: "the body without a header", header: null, consumed: 9, credits: 9 },
    { from: "the body with a header that is not a number", header: "?", consumed: 9, credits: 9 },
    { from: "neither", header: null, consumed: undefined, credits: 0 },
  ])("records the credits from $from", async ({ header, consumed, credits }) => {
    answerFetch(SEARCH_URL, () =>
      Response.json(
        { ...found, key_metadata: { credits_consumed: consumed } },
        { headers: header === null ? {} : { "X-Credits-Used": header } },
      ),
    );

    await client.request(search);

    expect(usage).toEqual([
      {
        provider: "context_dev",
        operation: "search",
        units: credits,
        costMicros: credits * 2000,
      },
    ]);
  });

  it.each([
    { answer: "JSON of another shape", body: JSON.stringify({ results: [{ title: 7 }] }) },
    { answer: "text that is not JSON", body: "Jane Example is looking for a crm" },
  ])("fails for good on $answer, after recording its cost", async ({ body }) => {
    answerFetch(SEARCH_URL, () => new Response(body, { headers: { "X-Credits-Used": "2" } }));

    const failure = client.request(search);

    await expect(failure).rejects.toMatchObject({
      name: "VendorError",
      provider: "context_dev",
      retryable: false,
      code: "invalid_response",
    });
    await expect(failure).rejects.not.toThrow("Jane Example");
    expect(usage).toMatchObject([{ units: 2, costMicros: 4000 }]);
  });

  it.each([
    { status: httpStatus.REQUEST_TIMEOUT, retryAfter: null, retryable: true, waits: null },
    { status: httpStatus.TOO_MANY_REQUESTS, retryAfter: "90", retryable: true, waits: 90 },
    { status: httpStatus.INTERNAL_SERVER_ERROR, retryAfter: null, retryable: true, waits: null },
    { status: httpStatus.CONFLICT, retryAfter: "5", retryable: true, waits: 5 },
    {
      status: httpStatus.CONFLICT,
      retryAfter: "Thu, 24 Dec 2026 12:00:00 GMT",
      retryable: true,
      waits: null,
    },
    { status: httpStatus.CONFLICT, retryAfter: null, retryable: false, waits: null },
    { status: httpStatus.PAYMENT_REQUIRED, retryAfter: null, retryable: false, waits: null },
  ])(
    "reads status $status with Retry-After $retryAfter as retryable: $retryable",
    async ({ status, retryAfter, retryable, waits }) => {
      answerFetch(SEARCH_URL, () =>
        Response.json(
          { error_code: "VENDOR_CODE", message: "Jane Example", request_id: "req_1" },
          { status, headers: retryAfter === null ? {} : { "Retry-After": retryAfter } },
        ),
      );

      await expect(client.request(search)).rejects.toMatchObject({
        message: `context_dev search failed: HTTP ${String(status)}, code VENDOR_CODE, request req_1`,
        retryable,
        code: "VENDOR_CODE",
        status,
        retryAfterSeconds: waits,
      });
    },
  );

  it("records what a failed request cost and copes with an error page", async () => {
    answerFetch(
      SEARCH_URL,
      () =>
        new Response("<h1>Not found</h1>", {
          status: httpStatus.NOT_FOUND,
          headers: { "X-Credits-Used": "1" },
        }),
    );

    await expect(client.request(search)).rejects.toMatchObject({
      retryable: false,
      code: null,
      status: httpStatus.NOT_FOUND,
    });
    expect(usage).toMatchObject([{ units: 1, costMicros: 2000 }]);
  });

  it("can be retried after a timeout", async () => {
    routeFetch(
      SEARCH_URL,
      ({ signal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(signal.reason));
        }),
    );

    await expect(client.request({ ...search, timeoutMs: 20 })).rejects.toMatchObject({
      message: "context_dev search did not answer within 0.02 seconds",
      retryable: true,
      code: "unreachable",
      status: null,
    });
  });

  it("can be retried after the connection breaks, keeping the original error and the cost", async () => {
    const broken = new TypeError("terminated");
    answerFetch(
      SEARCH_URL,
      () =>
        new Response(
          new ReadableStream({
            pull: (controller) => controller.error(broken),
          }),
          { headers: { "X-Credits-Used": "2" } },
        ),
    );

    const failure: unknown = await client.request(search).catch((err: unknown) => err);

    expect(failure).toMatchObject({ retryable: true, code: "unreachable" });
    expect(failure).toHaveProperty("cause", broken);
    expect(usage).toMatchObject([{ units: 2, costMicros: 4000 }]);
  });

  it.each([
    { key: "no key", value: undefined },
    { key: "a key that does not fit in a header", value: "context-test-key\nrest" },
  ])("fails for good with $key, before any request and without naming it", async ({ value }) => {
    mockEnv.CONTEXT_DEV_API_KEY = value;
    const requests = answerFetch(SEARCH_URL, () => Response.json(found));

    const failure: unknown = await client.request(search).catch((err: unknown) => err);

    expect(failure).toMatchObject({ retryable: false, code: "missing_key", cause: undefined });
    expect(String(failure)).not.toContain("context-test-key");
    expect(requests).toEqual([]);
    expect(usage).toEqual([]);
  });
});
