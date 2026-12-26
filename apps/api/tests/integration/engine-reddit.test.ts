import type { SignalQuery } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { outcomes } from "../helpers/engine-batch.js";
import { answerFetch, installFetchRoutes } from "../helpers/fetch-routes.js";
import { redditPost, SCRAPE_URL } from "../helpers/reddit-answers.js";

const { mockReportError } = vi.hoisted(() => {
  process.env.CONTEXT_DEV_API_KEY = "context-test-key";

  return { mockReportError: vi.fn() };
});

vi.mock("../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/error-reporting.js")>()),
  reportError: mockReportError,
}));

const { prisma } = await import("@huglead/db");
const { dispatchDueQueries } = await import("../../src/engine/dispatcher.js");
const { removePerson } = await import("../../src/engine/person.js");
const { signalSources } = await import("../../src/engine/sources/registry.js");
const { subscribeProduct } = await import("../../src/engine/subscriptions.js");
const { deliverQueryJobs, gradeJobsOf, phraseQuery, resetEngine, seedSubscriber, storedQuery } =
  await import("../helpers/engine-source.js");

const NOW = new Date();
const NEXT_RUN = new Date(NOW.getTime() + 3 * time.ONE_HOUR);
const POSTED_AT = new Date(NOW.getTime() - time.ONE_DAY);
const PHRASE = "alternative to Orbit";

function post(id: string, data: Parameters<typeof redditPost>[1] = {}) {
  return redditPost(id, {
    title: "Orbit alternatives?",
    posted_at: POSTED_AT.toISOString(),
    ...data,
  });
}

function answerParsed(parsed: unknown): void {
  answerFetch(SCRAPE_URL, () => Response.json({ parsed }, { headers: { "X-Credits-Used": "1" } }));
}

function answerPosts(...posts: ReturnType<typeof redditPost>[]): void {
  answerParsed({ success: true, data: { posts } });
}

function usageOfOneRead({ id: queryId }: Pick<SignalQuery, "id">) {
  return {
    queryId,
    provider: "context_dev",
    operation: "reddit_search",
    units: 1,
    costMicros: 2000,
  };
}

async function pollWhenDue(): Promise<void> {
  await dispatchDueQueries(NEXT_RUN);
  await deliverQueryJobs(signalSources);
}

beforeEach(async () => {
  mockReportError.mockClear();
  installFetchRoutes();
  await resetEngine();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

afterAll(async () => {
  await resetEngine();
  await prisma.$disconnect();
});

describe("polling Reddit on D1 (integration)", () => {
  it("stores new matching posts and has each product grade them once", async () => {
    const products = [await seedSubscriber("first"), await seedSubscriber("second")];

    for (const product of products) {
      await subscribeProduct(phraseQuery(product, PHRASE), NOW);
    }

    await removePerson("https://www.reddit.com/user/removed_invented");
    answerPosts(
      post("a", { body: "It is slow." }),
      post("unrelated", { title: "An alternative view on pricing" }),
      post("removed-person", { author: "Removed_Invented" }),
    );
    await deliverQueryJobs(signalSources);

    answerPosts(post("b"), post("a", { body: "It is slow." }));
    await pollWhenDue();

    const query = await prisma.signalQuery.findFirstOrThrow();
    const signals = await prisma.signal.findMany({ orderBy: { externalId: "asc" } });

    expect(signals.map(({ externalId }) => externalId)).toEqual(["a", "b"]);
    expect(signals[0]).toMatchObject({
      source: "reddit",
      kind: "asking",
      url: "https://www.reddit.com/r/invented/comments/a/",
      text: "Orbit alternatives?\n\nIt is slow.",
      authorHandle: "Robin_Invented",
      authorProfileUrl: "https://reddit.com/user/robin_invented",
      postedAt: POSTED_AT,
    });

    for (const product of products) {
      await expect(gradeJobsOf(product)).resolves.toEqual([["a"], ["b"]]);
    }

    const usage = usageOfOneRead(query);
    await expect(prisma.providerUsage.findMany()).resolves.toMatchObject([usage, usage, usage]);
    expect(mockReportError).not.toHaveBeenCalled();
  });

  it.each([
    { failure: "temporary", code: "WEBSITE_BLOCKED", outcome: { retryAfterSeconds: 30 } },
    { failure: "lasting", code: "INPUT_VALIDATION_ERROR", outcome: "acknowledged" },
  ])(
    "keeps the last run where it was, and what the read cost, after a $failure failure",
    async ({ code, outcome }) => {
      const product = await seedSubscriber("subscriber");
      const { query } = await subscribeProduct(phraseQuery(product, PHRASE), NOW);
      answerPosts();
      await deliverQueryJobs(signalSources);
      const { lastRunAt } = await storedQuery(query);

      answerParsed({ success: false, data: null, error_code: code });
      await pollWhenDue();

      expect(lastRunAt).not.toBeNull();
      await expect(storedQuery(query)).resolves.toMatchObject({ failureCount: 1, lastRunAt });
      expect([...outcomes.values()]).toEqual(["acknowledged", outcome]);
      expect(mockReportError).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ name: "VendorError", code }),
        expect.anything(),
      );
      await expect(prisma.signal.count()).resolves.toBe(0);
      const usage = usageOfOneRead(query);
      await expect(prisma.providerUsage.findMany()).resolves.toMatchObject([usage, usage, usage]);
    },
  );
});
