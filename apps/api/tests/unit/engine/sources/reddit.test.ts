import { httpStatus, time } from "@huglead/shared/constants";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import { redditSource } from "../../../../src/engine/sources/reddit.js";
import { answerFetch, installFetchRoutes, routeFetch } from "../../../helpers/fetch-routes.js";
import { redditPost, SCRAPE_URL } from "../../../helpers/reddit-answers.js";
import { competitorQuery, signalQuery } from "../../../helpers/signal-query.js";

const UrlBodySchema = z.object({ url: z.url() });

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
    { poll: "a poll 3 hours later", ms: 4 * time.ONE_HOUR, window: "day" },
    { poll: "a poll 3 days later", ms: 3 * time.ONE_DAY + time.ONE_HOUR, window: "week" },
  ])("asks for the most relevant posts of the past $window, uncached, on $poll", async (search) => {
    const requests = answerParsed({ success: true, data: { posts: [] } });

    await expect(pollFor('"alternative to" Orbit & co', search.ms)).resolves.toEqual({
      signals: [],
      cursor: null,
      isPartial: false,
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

  describe("on a first look at the past month", () => {
    const LAST_WEEK = "2026-12-20T10:00:00.000Z";
    const LAST_MONTH = "2026-12-01T10:00:00.000Z";

    function answerWindows(week: number, month: Response | null): string[] {
      const asked: string[] = [];

      routeFetch(SCRAPE_URL, async (request) => {
        const { url } = UrlBodySchema.parse(await request.json());
        const window = new URL(url).searchParams.get("t") ?? "";
        const recent = Array.from({ length: week }, (_, index) =>
          redditPost(`week-${String(index)}`, { title: "Orbit", posted_at: LAST_WEEK }),
        );
        const older = redditPost("older", { title: "Orbit", posted_at: LAST_MONTH });
        const unrelated = redditPost("unrelated", { posted_at: LAST_WEEK });
        const posts = window === "week" ? [...recent, unrelated] : [...recent.slice(0, 1), older];
        asked.push(window);

        return window === "month" && month !== null
          ? month
          : Response.json(
              { parsed: { success: true, data: { posts } } },
              { headers: { "X-Credits-Used": "1" } },
            );
      });

      return asked;
    }

    it("asks for the past week alone when 20 posts match", async () => {
      const asked = answerWindows(20, null);

      const { signals, usage } = await pollFor("orbit", time.THIRTY_DAYS);

      expect(asked).toEqual(["week"]);
      expect(signals).toHaveLength(20);
      expect(usage.units).toBe(1);
    });

    it("adds the posts of the past month when fewer match, each one once", async () => {
      const asked = answerWindows(19, null);

      const { isPartial, signals, usage } = await pollFor("orbit", time.THIRTY_DAYS);

      expect(asked).toEqual(["week", "month"]);
      expect(signals).toHaveLength(20);
      expect(signals.at(-1)?.externalId).toBe("older");
      expect(isPartial).toBe(false);
      expect(usage).toMatchObject({ units: 2, costMicros: 4000 });
    });

    it.each([
      { runCount: 1, isPartial: true },
      { runCount: 2, isPartial: false },
    ])(
      "keeps the week when the month cannot be read, and looks again: $isPartial after $runCount runs",
      async ({ isPartial, runCount }) => {
        answerWindows(1, new Response(null, { status: httpStatus.SERVICE_UNAVAILABLE }));

        const result = await redditSource.adapter.poll(
          signalQuery({ runCount, spec: { type: "phrase", phrase: "orbit" } }),
          new Date(Date.now() - time.THIRTY_DAYS),
        );

        expect(result).toMatchObject({ isPartial, signals: [{ externalId: "week-0" }] });
        expect(result.usage.units).toBe(1);
      },
    );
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
