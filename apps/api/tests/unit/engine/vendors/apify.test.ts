import { httpStatus } from "@huglead/shared/constants";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import type { ProviderUsageInput } from "../../../../src/engine/usage.js";
import { runActor } from "../../../../src/engine/vendors/apify.js";
import { answerFetch, installFetchRoutes } from "../../../helpers/fetch-routes.js";

vi.mock("../../../../src/env.js", () => ({ env: { APIFY_TOKEN: "apify-test-token" } }));

const RUN_URL =
  "https://api.apify.com/v2/actors/harvestapi~example-actor/run-sync-get-dataset-items?timeout=90&maxTotalChargeUsd=0.06";

const usage: ProviderUsageInput[] = [];

function run() {
  return runActor(
    {
      actor: "example-actor",
      input: { searchQueries: ["orbit login"], maxPosts: 25 },
      maxCostUsd: 0.06,
      itemSchema: z.object({ id: z.string() }),
    },
    async (row) => {
      usage.push(row);
    },
  );
}

function answer(body: unknown, status: number = httpStatus.CREATED): Request[] {
  return answerFetch(RUN_URL, () => Response.json(body, { status }));
}

function usageOf(units: number, costMicros: number): ProviderUsageInput {
  return { provider: "apify", operation: "example-actor", units, costMicros };
}

beforeEach(() => {
  usage.length = 0;
  installFetchRoutes();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("runActor", () => {
  it("runs the actor under its time and price caps, and records each item", async () => {
    const requests = answer([{ id: "post-1", type: "post" }, { id: 2 }]);

    await expect(run()).resolves.toEqual([{ id: "post-1" }]);

    expect(requests).toHaveLength(1);
    expect(requests[0]?.method).toBe("POST");
    expect(requests[0]?.headers.get("authorization")).toBe("Bearer apify-test-token");
    await expect(requests[0]?.json()).resolves.toEqual({
      searchQueries: ["orbit login"],
      maxPosts: 25,
    });
    expect(usage).toEqual([usageOf(2, 4000)]);
  });

  it("records the price of an empty run", async () => {
    answer([]);

    await expect(run()).resolves.toEqual([]);
    expect(usage).toEqual([usageOf(1, 1000)]);
  });

  it.each([
    { problem: "without a list", body: { message: "Robin Example" }, recorded: usageOf(1, 1000) },
    {
      problem: "without a usable item",
      body: [{ name: "Robin Example" }],
      recorded: usageOf(1, 2000),
    },
  ])("fails, and can be retried, on a run $problem", async ({ body, recorded }) => {
    answer(body);

    const failure = run();

    await expect(failure).rejects.toMatchObject({ code: "invalid_response", retryable: true });
    await expect(failure).rejects.not.toThrow("Robin Example");
    expect(usage).toEqual([recorded]);
  });

  it.each([
    {
      status: httpStatus.PAYMENT_REQUIRED,
      code: "not-enough-usage-to-run-paid-actor",
      retryable: false,
    },
    { status: httpStatus.REQUEST_TIMEOUT, code: "run-timeout-exceeded", retryable: true },
    { status: httpStatus.BAD_REQUEST, code: "invalid-input", retryable: false },
    { status: httpStatus.BAD_REQUEST, code: "run-failed", retryable: true },
  ])("reads $status $code as retryable: $retryable, and records nothing", async (expected) => {
    answer({ error: { type: expected.code, message: "Robin Example" } }, expected.status);

    const failure = run();

    await expect(failure).rejects.toMatchObject(expected);
    await expect(failure).rejects.not.toThrow("Robin Example");

    answer("Bad gateway", httpStatus.BAD_GATEWAY);
    await expect(run()).rejects.toMatchObject({ status: httpStatus.BAD_GATEWAY, code: null });
    expect(usage).toEqual([]);
  });
});
