import type { SignalKind } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import { answerFetch, installFetchRoutes } from "../helpers/fetch-routes.js";
import { SEARCH_URL, webResult } from "../helpers/web-answers.js";

vi.hoisted(() => {
  process.env.BASE_URL = "http://localhost:27440";
  process.env.CONTEXT_DEV_API_KEY = "context-test-key";
  process.env.WEBHOOK_SECRET = "webhook-test-secret";
});

const { prisma } = await import("@huglead/db");
const { dispatchDueQueries } = await import("../../src/engine/dispatcher.js");
const { signalSources } = await import("../../src/engine/sources/registry.js");
const { subscribeProduct } = await import("../../src/engine/subscriptions.js");
const { deliverQueryJobs, gradeJobsOf, phraseQuery, resetEngine, seedSubscriber, storedQuery } =
  await import("../helpers/engine-source.js");

const NOW = new Date();
const POSTED_AT = new Date(NOW.getTime() - time.ONE_DAY);
const PAGE = "https://news.example/orbit-raises";

const SearchBodySchema = z.object({
  index: z.object({ id: z.string(), date: z.object({ from: z.string() }) }),
});

function page(url: string, data: Parameters<typeof webResult>[1] = {}) {
  return webResult(url, {
    title: "Orbit raises a seed round",
    description: "The money goes into support.",
    published_at: POSTED_AT.toISOString(),
    ...data,
  });
}

function answerPages(...results: ReturnType<typeof webResult>[]): Request[] {
  return answerFetch(SEARCH_URL, () =>
    Response.json({ results }, { headers: { "X-Credits-Used": "1" } }),
  );
}

async function subscribeTo(phrase: string, kind: SignalKind) {
  const product = await seedSubscriber("subscriber");
  const { query } = await subscribeProduct(
    { ...phraseQuery(product, phrase), source: "web", kind },
    NOW,
  );

  return { product, query };
}

async function searchedFrom(request: Request | undefined) {
  const { index } = SearchBodySchema.parse(await request?.json());
  return { index: index.id, from: index.date.from };
}

function utcDay(date: Date | null, msBefore: number): string {
  return new Date(Number(date) - msBefore).toISOString().slice(0, 10);
}

beforeEach(async () => {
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

describe("searching the web without a public address for webhooks, on D1 (integration)", () => {
  it("stores each matching page once and searches again a day later", async () => {
    const { product, query } = await subscribeTo("Orbit raises seed", "funding");
    const firstSearch = answerPages(
      page(PAGE),
      page(`${PAGE}#comments`),
      page("https://news.example/undated", { published_at: null }),
      page("https://www.linkedin.com/posts/orbit"),
      page("https://news.example/unrelated", { title: "A seed bank", description: "In Oslo." }),
    );
    await deliverQueryJobs(signalSources);
    const { lastRunAt } = await storedQuery(query);

    expect(firstSearch).toHaveLength(1);
    await expect(searchedFrom(firstSearch[0])).resolves.toEqual({
      index: "news",
      from: utcDay(lastRunAt, time.ONE_WEEK),
    });

    const secondSearch = answerPages(page(`${PAGE}#top`));
    await dispatchDueQueries(new Date(NOW.getTime() + time.ONE_DAY - time.ONE_MINUTE));
    await deliverQueryJobs(signalSources);
    expect(secondSearch).toEqual([]);

    await dispatchDueQueries(new Date(NOW.getTime() + time.ONE_DAY));
    await deliverQueryJobs(signalSources);

    expect(secondSearch).toHaveLength(1);
    await expect(searchedFrom(secondSearch[0])).resolves.toEqual({
      index: "news",
      from: utcDay(lastRunAt, time.ONE_HOUR),
    });
    await expect(prisma.signal.findMany()).resolves.toMatchObject([
      {
        source: "web",
        externalId: PAGE,
        kind: "funding",
        url: PAGE,
        text: "Orbit raises a seed round\nThe money goes into support.",
        authorProfileUrl: null,
        companyDomain: null,
        postedAt: POSTED_AT,
      },
    ]);
    await expect(gradeJobsOf(product)).resolves.toEqual([[PAGE]]);

    const usage = { queryId: query.id, operation: "web_search", units: 1, costMicros: 2000 };
    await expect(prisma.providerUsage.findMany()).resolves.toMatchObject([usage, usage]);
  });

  it("counts what a search cost when its answer cannot be used", async () => {
    const { query } = await subscribeTo("Orbit raises seed", "funding");
    answerFetch(SEARCH_URL, () =>
      Response.json({ results: null }, { headers: { "X-Credits-Used": "1" } }),
    );

    await deliverQueryJobs(signalSources);

    await expect(storedQuery(query)).resolves.toMatchObject({ failureCount: 1, lastRunAt: null });
    await expect(prisma.providerUsage.findMany()).resolves.toMatchObject([
      { queryId: query.id, operation: "web_search", units: 1, costMicros: 2000 },
    ]);
  });
});
