import { time } from "@huglead/shared/constants";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { redditSource } from "../../../../src/engine/sources/reddit.js";
import { answerFetch, installFetchRoutes } from "../../../helpers/fetch-routes.js";
import { redditPost, SCRAPE_URL } from "../../../helpers/reddit-answers.js";
import { competitorQuery, signalQuery } from "../../../helpers/signal-query.js";

vi.hoisted(() => {
  process.env.CONTEXT_DEV_API_KEY = "context-test-key";
});

function pollFor(phrase: string, lookBackMs: number = time.ONE_HOUR) {
  return redditSource.adapter.poll(
    signalQuery({ kind: "complaining", spec: { type: "phrase", phrase } }),
    new Date(Date.now() - lookBackMs),
  );
}

function answerParsed(parsed: unknown): Request[] {
  return answerFetch(SCRAPE_URL, () =>
    Response.json({ parsed }, { headers: { "X-Credits-Used": "1" } }),
  );
}

beforeEach(() => {
  installFetchRoutes();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the Reddit source", () => {
  it.each([
    { poll: "a first look", ms: time.THIRTY_DAYS, window: "month" },
    { poll: "a poll 3 hours later", ms: 4 * time.ONE_HOUR, window: "day" },
    { poll: "a poll 3 days later", ms: 3 * time.ONE_DAY + time.ONE_HOUR, window: "week" },
    { poll: "a poll 8 days later", ms: 8 * time.ONE_DAY + time.ONE_HOUR, window: "month" },
  ])("asks for the most relevant posts of the past $window, uncached, on $poll", async (search) => {
    const requests = answerParsed({ success: true, data: { posts: [] } });

    await expect(pollFor('"alternative to" Orbit & co', search.ms)).resolves.toEqual({
      signals: [],
      cursor: null,
      usage: { provider: "context_dev", operation: "reddit_search", units: 1, costMicros: 2000 },
    });

    expect(requests).toHaveLength(1);
    await expect(requests[0]?.json()).resolves.toEqual({
      url: `https://www.reddit.com/search?q=alternative+to+Orbit+%26+co&type=link&sort=relevance&t=${search.window}`,
      formats: { parse: true },
      parseParams: { type: "prebuilt", parser: "reddit-search", limit: 100 },
      maxAgeMs: 0,
    });
  });

  it("turns each matching post by a known author into a signal, however old it is", async () => {
    answerParsed({
      success: true,
      data: {
        posts: [
          redditPost("text", { title: "Orbit alternatives?", body: "It is *slow*." }),
          redditPost("link", {
            title: "An alternative to Orbit",
            body: null,
            posted_at: "2026-12-01T08:30:00+00:00",
          }),
          redditPost("in-body", { title: "Help", body: "Which alternative is close to Orbit?" }),
          redditPost("unrelated", { title: "An alternative view on pricing" }),
          redditPost("deleted-author", { title: "Orbit alternatives?", author: null }),
          redditPost("removed", { title: "Orbit alternatives?", removed_by: "moderator" }),
        ],
      },
    });

    const { signals } = await pollFor("alternative to Orbit");

    expect(signals.map(({ externalId }) => externalId)).toEqual(["text", "link", "in-body"]);
    expect(signals[0]).toEqual({
      externalId: "text",
      kind: "complaining",
      url: "https://www.reddit.com/r/invented/comments/text/",
      authorName: null,
      authorHandle: "Robin_Invented",
      authorProfileUrl: "https://www.reddit.com/user/Robin_Invented",
      authorHeadline: null,
      companyName: null,
      companyDomain: null,
      text: "Orbit alternatives?\n\nIt is *slow*.",
      parentUrl: null,
      postedAt: new Date("2026-12-20T10:00:00.000Z"),
    });
    expect(signals[1]).toMatchObject({
      text: "An alternative to Orbit",
      postedAt: new Date("2026-12-01T08:30:00.000Z"),
    });
  });

  it.each([
    { code: "WEBSITE_BLOCKED", retryable: true },
    { code: "WEBSITE_ACCESS_ERROR", retryable: true },
    { code: "REQUEST_TIMEOUT", retryable: true },
    { code: "INTERNAL_ERROR", retryable: true },
    { code: "INPUT_VALIDATION_ERROR", retryable: false },
    { code: undefined, retryable: false },
  ])("fails on a read that failed with $code, retryable: $retryable", async (failure) => {
    answerParsed({ success: false, data: null, error_code: failure.code });

    await expect(pollFor("orbit")).rejects.toMatchObject({
      name: "VendorError",
      provider: "context_dev",
      code: failure.code ?? null,
      retryable: failure.retryable,
    });
  });

  it.each([
    { answer: "no data", data: null },
    {
      answer: "a post without a readable date",
      data: { posts: [redditPost("a", { posted_at: "?" })] },
    },
  ])("fails on a successful read with $answer", async ({ data }) => {
    answerParsed({ success: true, data });

    await expect(pollFor("orbit")).rejects.toMatchObject({
      code: "invalid_response",
      retryable: false,
    });
  });

  it("refuses a competitor before any request", async () => {
    const requests = answerParsed({ success: true, data: { posts: [] } });

    await expect(redditSource.adapter.poll(competitorQuery, new Date())).rejects.toMatchObject({
      name: "VendorError",
      retryable: false,
    });
    expect(requests).toEqual([]);
  });
});
