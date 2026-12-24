import { httpStatus } from "@huglead/shared/constants";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import type { ProviderUsageInput } from "../../../../src/engine/usage.js";
import { searchTweets } from "../../../../src/engine/vendors/socialdata.js";
import { answerFetch, installFetchRoutes } from "../../../helpers/fetch-routes.js";

vi.mock("../../../../src/env.js", () => ({ env: { SOCIALDATA_API_KEY: "socialdata-test-key" } }));

const SEARCH_URL =
  "https://api.socialdata.tools/twitter/search?query=orbit+login+since_id%3A7&type=Latest";

const usage: ProviderUsageInput[] = [];

function search(cursor: string | null = null) {
  return searchTweets(
    { query: "orbit login since_id:7", cursor, tweetSchema: z.object({ id_str: z.string() }) },
    async (row) => {
      usage.push(row);
    },
  );
}

function usageOf(units: number): ProviderUsageInput {
  return { provider: "socialdata", operation: "twitter.search", units, costMicros: units * 200 };
}

beforeEach(() => {
  usage.length = 0;
  installFetchRoutes();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("searchTweets", () => {
  it("asks for the newest tweets, page by page, and records each tweet", async () => {
    const first = answerFetch(SEARCH_URL, () =>
      Response.json({ next_cursor: "page-2", tweets: [{ id_str: "9" }, { id: 8 }] }),
    );
    const second = answerFetch(`${SEARCH_URL}&cursor=page-2`, () =>
      Response.json({ next_cursor: null, tweets: [] }),
    );

    await expect(search()).resolves.toEqual({ nextCursor: "page-2", tweets: [{ id_str: "9" }] });
    await expect(search("page-2")).resolves.toEqual({ nextCursor: null, tweets: [] });

    expect(first[0]?.headers.get("authorization")).toBe("Bearer socialdata-test-key");
    expect(second).toHaveLength(1);
    expect(usage).toEqual([usageOf(2), usageOf(1)]);
  });

  it("reads a 404 in the body of a 200 as an empty page", async () => {
    answerFetch(SEARCH_URL, () => Response.json({ status: httpStatus.NOT_FOUND }));

    await expect(search()).resolves.toEqual({ nextCursor: null, tweets: [] });
  });

  it.each([
    { problem: "without a list", body: { status: "error", message: "Robin Example" } },
    { problem: "without a usable tweet", body: { tweets: [{ name: "Robin Example" }] } },
  ])("fails, and can be retried, on a 200 $problem", async ({ body }) => {
    answerFetch(SEARCH_URL, () => Response.json(body));

    const failure = search();

    await expect(failure).rejects.toMatchObject({ code: "invalid_response", retryable: true });
    await expect(failure).rejects.not.toThrow("Robin Example");
    expect(usage).toEqual([usageOf(1)]);
  });

  it.each([
    {
      status: httpStatus.PAYMENT_REQUIRED,
      body: { message: "Robin Example" },
      error: {
        status: httpStatus.PAYMENT_REQUIRED,
        code: "insufficient_balance",
        retryable: false,
      },
      units: [],
    },
    {
      status: httpStatus.NOT_FOUND,
      body: {},
      error: { status: httpStatus.NOT_FOUND, code: null, retryable: false },
      units: [],
    },
    {
      status: httpStatus.OK,
      body: { status: httpStatus.SERVICE_UNAVAILABLE, tweets: [] },
      error: { status: httpStatus.SERVICE_UNAVAILABLE, code: null, retryable: true },
      units: [1],
    },
  ])("fails on $status with body $body", async ({ body, error, status, units }) => {
    answerFetch(SEARCH_URL, () => Response.json(body, { status }));

    const failure = search();

    await expect(failure).rejects.toMatchObject(error);
    await expect(failure).rejects.not.toThrow("Robin Example");
    expect(usage).toEqual(units.map(usageOf));
  });
});
