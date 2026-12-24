import { httpStatus } from "@huglead/shared/constants";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import type { ProviderUsageInput } from "../../../../src/engine/usage.js";
import { tregClient, type TregRequest } from "../../../../src/engine/vendors/treg.js";
import { usableItems } from "../../../../src/engine/vendors/vendor-answer.js";
import { answerFetch, installFetchRoutes } from "../../../helpers/fetch-routes.js";

interface MockEnv {
  TREG_TOKEN: string | undefined;
}

const { mockEnv } = vi.hoisted(() => {
  const env: MockEnv = { TREG_TOKEN: undefined };
  return { mockEnv: env };
});

vi.mock("../../../../src/env.js", () => ({ env: mockEnv }));

const ENDPOINT = "example.posts.search";
const CALL_URL = `https://treg.to/call/${ENDPOINT}`;
const NEXT_RUN = new Date("2026-12-24T12:00:00.000Z");

const PostsSchema = z.object({ elements: usableItems(z.object({ id: z.string() })) });

const search: TregRequest<z.infer<typeof PostsSchema>> = {
  endpoint: ENDPOINT,
  method: "POST",
  params: { search: "orbit login", page: 1 },
  maxCostUsd: 0.005,
  item: 1,
  schema: PostsSchema,
};

const found = { elements: [{ id: "post-1" }], status: httpStatus.OK };

const usage: ProviderUsageInput[] = [];
const client = tregClient({ id: "query-1", nextRunAt: NEXT_RUN }, async (row) => {
  usage.push(row);
});

interface AnswerCase {
  body: unknown;
  headers: Record<string, string>;
}

function answer(
  body: unknown,
  headers: Record<string, string>,
  status: number = httpStatus.OK,
): void {
  answerFetch(CALL_URL, () => Response.json(body, { status, headers }));
}

function usageOf(costMicros: number): ProviderUsageInput {
  return { provider: "treg", operation: ENDPOINT, units: 1, costMicros };
}

beforeEach(() => {
  usage.length = 0;
  mockEnv.TREG_TOKEN = "treg-test-token";
  installFetchRoutes();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("tregClient", () => {
  it("sends the token, price ceiling and idempotency key, and records the charge", async () => {
    const requests = answerFetch(CALL_URL, () =>
      Response.json(found, { headers: { "X-Treg-Cost-Micro": "4000" } }),
    );

    await expect(client.request(search)).resolves.toEqual({ elements: [{ id: "post-1" }] });

    const [request] = requests;
    expect(request?.method).toBe("POST");
    expect(request?.headers.get("x-treg-token")).toBe("treg-test-token");
    expect(request?.headers.has("authorization")).toBe(false);
    expect(request?.headers.get("x-treg-route-max-cost")).toBe("0.005");
    expect(request?.headers.get("cache-control")).toBe("no-cache");
    expect(request?.headers.get("idempotency-key")).toBe(
      `query-1:${String(NEXT_RUN.getTime())}:${ENDPOINT}:1`,
    );
    await expect(request?.json()).resolves.toEqual({ search: "orbit login", page: 1 });
    expect(usage).toEqual([usageOf(4000)]);
  });

  it("puts the parameters of a GET in its query string", async () => {
    const requests = answerFetch(`${CALL_URL}?search=c%2B%2B+orbit&page=1`, () =>
      Response.json(found),
    );

    await client.request({ ...search, method: "GET", params: { search: "c++ orbit", page: 1 } });

    expect(requests).toHaveLength(1);
    expect(requests[0]?.method).toBe("GET");
  });

  it("records the price ceiling for a success without a cost, and nothing for a failure", async () => {
    answer(found, {});
    await client.request(search);
    answer({}, {}, httpStatus.BAD_GATEWAY);
    await expect(client.request(search)).rejects.toMatchObject({ status: httpStatus.BAD_GATEWAY });

    expect(usage).toEqual([usageOf(5000), usageOf(0)]);
  });

  it.each<AnswerCase & { sign: string; status: number }>([
    {
      sign: "a 404 in the body",
      body: { elements: null, status: httpStatus.NOT_FOUND },
      headers: {},
      status: httpStatus.OK,
    },
    {
      sign: "the empty header",
      body: {},
      headers: { "X-Treg-Result-State": "empty" },
      status: httpStatus.NOT_FOUND,
    },
  ])("reads $sign as an empty result", async ({ body, headers, status }) => {
    answer(body, { "X-Treg-Cost-Micro": "4000", ...headers }, status);

    await expect(client.request(search)).resolves.toBeNull();
    expect(usage).toEqual([usageOf(4000)]);
  });

  it.each<AnswerCase & { error: object; problem: string }>([
    {
      problem: "a status in the body",
      body: { elements: null, status: httpStatus.SERVICE_UNAVAILABLE, error: "Robin Example" },
      headers: {},
      error: { status: httpStatus.SERVICE_UNAVAILABLE, code: null },
    },
    {
      problem: "a failed upstream",
      body: found,
      headers: { "X-Treg-Upstream-Failed": "1" },
      error: { status: httpStatus.FAILED_DEPENDENCY, code: null },
    },
    {
      problem: "a missing list",
      body: { status: httpStatus.OK },
      headers: {},
      error: { status: httpStatus.OK, code: "invalid_response" },
    },
    {
      problem: "no usable item",
      body: { elements: [{ name: "Robin Example" }, 7] },
      headers: {},
      error: { status: httpStatus.OK, code: "invalid_response" },
    },
  ])("fails on a 200 with $problem, retryable only when free", async ({ body, headers, error }) => {
    answer(body, { "X-Treg-Cost-Micro": "0", ...headers });
    const free = client.request(search);
    await expect(free).rejects.toMatchObject({ ...error, retryable: true });
    await expect(free).rejects.not.toThrow("Robin Example");

    answer(body, { "X-Treg-Cost-Micro": "4000", ...headers });
    await expect(client.request(search)).rejects.toMatchObject({ ...error, retryable: false });

    expect(usage).toEqual([usageOf(0), usageOf(4000)]);
  });

  it("knows a replayed answer, and never retries one that was charged the first time", async () => {
    const replay = {
      "X-Treg-Cost-Micro": "0",
      "X-Treg-Idempotent-Replay": "true",
      "X-Treg-Original-Cost-Micro": "4000",
    };
    answer({ status: httpStatus.OK }, replay);
    await expect(client.request(search)).rejects.toMatchObject({
      code: "invalid_response",
      retryable: false,
    });
    expect(client.isReplay()).toBe(true);

    answer(found, { "X-Treg-Cost-Micro": "4000" });
    await client.request(search);
    expect(client.isReplay()).toBe(false);
    expect(usage).toEqual([usageOf(0), usageOf(4000)]);
  });

  it.each([
    { status: httpStatus.CONFLICT, retryable: true },
    { status: httpStatus.FAILED_DEPENDENCY, retryable: true },
    { status: httpStatus.TOO_MANY_REQUESTS, retryable: true },
    { status: httpStatus.PAYMENT_REQUIRED, retryable: false },
  ])("names treg's own code for status $status", async ({ status, retryable }) => {
    const body = { detail: { error: "example_code", message: "Robin Example" } };

    answer(body, { "X-Treg-Error": "1" }, status);
    const failure = client.request(search);
    await expect(failure).rejects.toMatchObject({ status, code: "example_code", retryable });
    await expect(failure).rejects.not.toThrow("Robin Example");

    answer(body, {}, status);
    await expect(client.request(search)).rejects.toMatchObject({ status, code: null });
  });

  it.each([
    { key: "no token", value: undefined },
    { key: "a token that does not fit in a header", value: "treg-test-token\nrest" },
  ])("fails for good with $key, without naming it", async ({ value }) => {
    mockEnv.TREG_TOKEN = value;
    const requests = answerFetch(CALL_URL, () => Response.json(found));

    const failure: unknown = await client.request(search).catch((err: unknown) => err);

    expect(failure).toMatchObject({ retryable: false, code: "missing_key" });
    expect(String(failure)).not.toContain("treg-test-token");
    expect(requests).toEqual([]);
    expect(usage).toEqual([]);
  });
});
