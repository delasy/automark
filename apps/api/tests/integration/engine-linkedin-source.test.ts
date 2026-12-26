import { prisma, type SignalQuery } from "@huglead/db";
import { httpStatus, time } from "@huglead/shared/constants";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { removePerson } from "../../src/engine/person.js";
import { env } from "../../src/env.js";
import { poll, pollTimes, RETRIED, storedIds, subscribeTo } from "../helpers/engine-poll.js";
import { resetEngine, storedQuery } from "../helpers/engine-source.js";
import { answerFetch, installFetchRoutes } from "../helpers/fetch-routes.js";

const { mockReportMessage } = vi.hoisted(() => ({ mockReportMessage: vi.fn() }));

vi.mock("../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/error-reporting.js")>()),
  reportError: vi.fn(),
  reportMessage: mockReportMessage,
}));

const NOW = new Date("2026-12-24T12:00:00.000Z");
const ENDPOINT = "harvestapi.linkedin.post.search";
const ACTOR_URL =
  "https://api.apify.com/v2/actors/harvestapi~linkedin-post-search/run-sync-get-dataset-items?timeout=90&maxTotalChargeUsd=0.06";
const FIRST_LOOK = "sortBy=relevance&postedLimit=month";
const DAY_LOOK = "sortBy=date&postedLimit=24h";
const WEEK_LOOK = "sortBy=date&postedLimit=week";
const TEXT = "We are looking for an alternative to Orbit.";
const POSTED_AT = "2026-12-20T09:15:00.000Z";

function postUrl(id: string): string {
  return `https://www.linkedin.com/posts/robin-example_studio-activity-${id}-AbCd`;
}

function post(id: string, data: object = {}) {
  return {
    id,
    linkedinUrl: postUrl(id),
    content: TEXT,
    author: {
      type: "profile",
      name: "Robin Example",
      publicIdentifier: "robin-example",
      linkedinUrl:
        "https://www.linkedin.com/in/robin-example?miniProfileUrn=urn%3Ali%3Afsd_profile%3AACoAAExampleRobin",
      info: "Founder at Example Studio",
    },
    postedAt: { timestamp: Date.parse(POSTED_AT), date: POSTED_AT },
    ...data,
  };
}

function answerTreg(look: string, answer: () => Response): Request[] {
  const search = `search=alternative+to+orbit&${look}&page=1`;
  return answerFetch(`https://treg.to/call/${ENDPOINT}?${search}`, answer);
}

function findPosts(look: string, elements: object[]): Request[] {
  return answerTreg(look, () =>
    Response.json(
      { elements, status: httpStatus.OK, cost: 0.5 },
      { headers: { "X-Treg-Cost-Micro": "4000" } },
    ),
  );
}

function answerApify(items: object[]): Request[] {
  return answerFetch(ACTOR_URL, () =>
    Response.json(
      items.map((item) => ({ ...item, type: "post" })),
      { status: httpStatus.CREATED },
    ),
  );
}

async function subscribeLinkedIn(): Promise<SignalQuery> {
  return subscribeTo("linkedin", { type: "phrase", phrase: 'Alternative to "Orbit"' });
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  mockReportMessage.mockClear();
  env.TREG_TOKEN = "treg-test-token";
  env.APIFY_TOKEN = "apify-test-token";
  await resetEngine();
  installFetchRoutes();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

afterAll(async () => {
  await resetEngine();
  await prisma.$disconnect();
});

describe("polling LinkedIn phrases on D1 (integration)", () => {
  it("stores the matching posts of one page, by a person or by a company page", async () => {
    const query = await subscribeLinkedIn();
    const { nextRunAt } = await storedQuery(query);
    const requests = findPosts(FIRST_LOOK, [
      post("71"),
      post("72", {
        content: "Which tool could replace Orbit?",
        author: {
          type: "company",
          name: "Example Works",
          publicIdentifier: "example-works",
          linkedinUrl: "https://www.linkedin.com/company/example-works",
          info: "250 followers",
        },
      }),
      post("73", { content: "Orbit is down again" }),
      post("74", { postedAt: null }),
      post("75", { author: { type: "profile", name: "Robin Example" } }),
    ]);

    await expect(poll(query)).resolves.toBe("acknowledged");

    expect(requests).toHaveLength(1);
    expect(requests[0]?.headers.get("x-treg-route-max-cost")).toBe("0.005");
    expect(requests[0]?.headers.get("idempotency-key")).toBe(
      `${query.id}:${String(nextRunAt.getTime())}:${ENDPOINT}:1`,
    );
    await expect(prisma.signal.findMany({ orderBy: { externalId: "asc" } })).resolves.toMatchObject(
      [
        {
          externalId: "post:71",
          source: "linkedin",
          kind: "asking",
          url: postUrl("71"),
          authorName: "Robin Example",
          authorHandle: "robin-example",
          authorProfileUrl: "https://linkedin.com/in/robin-example",
          authorMemberUrl: "https://linkedin.com/in/ACoAAExampleRobin",
          authorHeadline: "Founder at Example Studio",
          companyName: null,
          companyDomain: null,
          text: TEXT,
          parentUrl: null,
          postedAt: new Date(POSTED_AT),
        },
        {
          externalId: "post:72",
          url: postUrl("72"),
          authorName: null,
          authorHandle: null,
          authorProfileUrl: null,
          authorMemberUrl: null,
          authorHeadline: null,
          companyName: "Example Works",
          companyDomain: null,
          text: "Which tool could replace Orbit?",
        },
      ],
    );
    await expect(prisma.providerUsage.findMany()).resolves.toMatchObject([
      { queryId: query.id, provider: "treg", operation: ENDPOINT, units: 1, costMicros: 4000 },
    ]);
    await expect(storedQuery(query)).resolves.toMatchObject({ cursor: null, lastRunAt: NOW });
  });

  it("stores an author without a link under the profile of their handle, until they are removed", async () => {
    const query = await subscribeLinkedIn();
    const author = { type: "profile", name: "Robin Example", publicIdentifier: "Robin-Example" };
    findPosts(FIRST_LOOK, [
      post("71", { author }),
      post("72", { author: { ...author, linkedinUrl: "robin-example" } }),
    ]);
    const profileUrl = "https://linkedin.com/in/robin-example";

    await poll(query);
    await expect(prisma.signal.findMany()).resolves.toMatchObject([
      { authorHandle: "Robin-Example", authorProfileUrl: profileUrl },
      { authorHandle: "Robin-Example", authorProfileUrl: profileUrl },
    ]);

    await expect(removePerson(profileUrl)).resolves.toMatchObject({ signals: 2 });
    vi.setSystemTime(NOW.getTime() + time.ONE_DAY);
    findPosts(WEEK_LOOK, [post("73", { author }), post("74")]);
    await expect(poll(query)).resolves.toBe("acknowledged");
    await expect(storedIds()).resolves.toEqual([]);
  });

  it("skips a search that asks for followers on X, without a paid call", async () => {
    const query = await subscribeTo("linkedin", {
      type: "followers",
      domain: "orbit.example",
      xHandle: "orbit_hq",
    });

    await expect(poll(query)).resolves.toBe("acknowledged");

    await expect(storedIds()).resolves.toEqual([]);
    await expect(prisma.providerUsage.count()).resolves.toBe(0);
    expect(mockReportMessage).toHaveBeenCalledExactlyOnceWith(expect.any(String), "warning", {
      extra: { queryId: query.id },
    });
  });

  it("asks for the month's most relevant posts first and after a long gap, else for the newest of a window that covers everything since the last run and its overlap", async () => {
    const query = await subscribeLinkedIn();
    const month = findPosts(FIRST_LOOK, []);
    const week = findPosts(WEEK_LOOK, []);
    const day = answerTreg(DAY_LOOK, () => Response.json({ status: httpStatus.NOT_FOUND }));
    const pollAfter = async (gapMs: number) => {
      vi.setSystemTime(Date.now() + gapMs);
      await expect(poll(query)).resolves.toBe("acknowledged");

      return { day: day.length, week: week.length, month: month.length };
    };
    const overlap = time.ONE_HOUR;

    await expect(pollAfter(0)).resolves.toEqual({ day: 0, week: 0, month: 1 });
    await expect(pollAfter(time.ONE_DAY - overlap)).resolves.toEqual({ day: 1, week: 0, month: 1 });
    await expect(pollAfter(time.ONE_DAY - overlap + 1)).resolves.toEqual({
      day: 1,
      week: 1,
      month: 1,
    });
    await expect(pollAfter(time.ONE_WEEK - overlap)).resolves.toEqual({
      day: 1,
      week: 2,
      month: 1,
    });
    await expect(pollAfter(time.ONE_WEEK - overlap + 1)).resolves.toEqual({
      day: 1,
      week: 2,
      month: 2,
    });
  });
});

describe("switching LinkedIn phrases to their backup on D1 (integration)", () => {
  it("serves an outage from Apify, then returns to treg, storing each post once", async () => {
    const query = await subscribeLinkedIn();
    findPosts(FIRST_LOOK, [post("71")]);
    await poll(query);

    const outage = NOW.getTime() + time.ONE_DAY;
    vi.setSystemTime(outage);
    const failed = answerTreg(WEEK_LOOK, () =>
      Response.json(
        { elements: null, status: httpStatus.SERVICE_UNAVAILABLE, error: "down" },
        {
          headers: { "X-Treg-Cost-Micro": "0" },
        },
      ),
    );
    const backup = answerApify([
      post("71"),
      post("72"),
      post("73", { content: "Orbit is down again" }),
    ]);

    await expect(pollTimes(3, query)).resolves.toEqual([RETRIED, RETRIED, "acknowledged"]);

    expect(failed).toHaveLength(3);
    expect(backup).toHaveLength(1);
    await expect(backup[0]?.json()).resolves.toEqual({
      searchQueries: ["alternative to orbit"],
      maxPosts: 25,
      postedLimit: "week",
      sortBy: "date",
      profileScraperMode: "short",
    });
    await expect(storedIds()).resolves.toEqual(["post:71", "post:72"]);
    await expect(
      prisma.providerUsage.findMany({ orderBy: { costMicros: "asc" } }),
    ).resolves.toMatchObject([
      { queryId: query.id, provider: "treg", units: 1, costMicros: 0 },
      { queryId: query.id, provider: "treg", units: 1, costMicros: 0 },
      { queryId: query.id, provider: "treg", units: 1, costMicros: 0 },
      { queryId: query.id, provider: "treg", units: 1, costMicros: 4000 },
      {
        queryId: query.id,
        provider: "apify",
        operation: "linkedin-post-search",
        units: 3,
        costMicros: 6000,
      },
    ]);
    expect(mockReportMessage).toHaveBeenCalledExactlyOnceWith(expect.any(String), "warning", {
      extra: {
        source: "linkedin",
        provider: "treg",
        code: null,
        status: httpStatus.SERVICE_UNAVAILABLE,
      },
    });

    vi.setSystemTime(outage + time.ONE_HOUR);
    const recovered = findPosts(DAY_LOOK, [post("72"), post("74")]);
    await expect(poll(query)).resolves.toBe("acknowledged");
    expect(recovered).toHaveLength(1);
    expect(backup).toHaveLength(1);
    await expect(storedIds()).resolves.toEqual(["post:71", "post:72", "post:74"]);
  });

  it.each([
    { code: "insufficient_balance", status: httpStatus.PAYMENT_REQUIRED },
    { code: "platform_daily_cap_reached", status: httpStatus.TOO_MANY_REQUESTS },
  ])("moves to Apify at once when treg refuses with $code", async ({ code, status }) => {
    const query = await subscribeLinkedIn();
    answerTreg(FIRST_LOOK, () =>
      Response.json(
        { detail: { error: code, message: "Top up" } },
        { status, headers: { "X-Treg-Error": "1" } },
      ),
    );
    const backup = answerApify([post("71")]);

    await expect(poll(query)).resolves.toBe("acknowledged");

    await expect(backup[0]?.json()).resolves.toMatchObject({
      postedLimit: "month",
      sortBy: "relevance",
    });
    await expect(storedIds()).resolves.toEqual(["post:71"]);
    expect(mockReportMessage).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining("Add money"),
      "error",
      { extra: { provider: "treg", code, status } },
    );
  });
});
