import { prisma, repositories, type SignalQuery } from "@huglead/db";
import { httpStatus, time } from "@huglead/shared/constants";
import fc from "fast-check";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pollFollowers } from "../../src/engine/sources/x-followers.js";
import { env } from "../../src/env.js";
import {
  loggedPoll,
  poll,
  pollTimes,
  RETRIED,
  storedIds,
  subscribeTo,
} from "../helpers/engine-poll.js";
import { resetEngine, storedQuery } from "../helpers/engine-source.js";
import { answerFetch, installFetchRoutes } from "../helpers/fetch-routes.js";

const { mockReportMessage } = vi.hoisted(() => ({ mockReportMessage: vi.fn() }));

vi.mock("../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/error-reporting.js")>()),
  reportError: vi.fn(),
  reportMessage: mockReportMessage,
}));

const NOW = new Date("2026-12-24T12:00:00.000Z");
const ENDPOINT = "getxapi.x.user.followers";
const SPEC = { type: "followers", domain: "orbit.example", xHandle: "orbit_hq" } as const;

function follower(id: number, data: object = {}) {
  return {
    type: "user",
    id: String(id),
    userName: `robin_${String(id)}`,
    name: "Robin Example",
    url: `https://x.com/robin_${String(id)}`,
    protected: false,
    description: "Runs a two-person studio",
    location: "",
    followers: 1,
    following: 19,
    tweets: 4,
    createdAt: "Fri Oct 31 00:02:01 +0000 2025",
    ...data,
  };
}

function idsDown(from: number, count: number): number[] {
  return Array.from({ length: count }, (_, index) => from - index);
}

function followersDown(from: number, count: number) {
  return idsDown(from, count).map((id) => follower(id));
}

function answerPage(answer: () => Response): Request[] {
  return answerFetch(`https://treg.to/call/${ENDPOINT}?userName=${SPEC.xHandle}`, answer);
}

function answerFollowers(followers: object[]): Request[] {
  return answerPage(() =>
    Response.json(
      {
        userName: SPEC.xHandle,
        user_count: followers.length,
        has_more: true,
        next_cursor: "page-2",
        followers,
      },
      { headers: { "X-Treg-Cost-Micro": "500" } },
    ),
  );
}

function externalIds(ids: readonly number[]): string[] {
  return ids.map((id) => `follow:${SPEC.xHandle}:${String(id)}:${SPEC.domain}`).toSorted();
}

function cursorOf(ids: readonly number[]): string {
  return JSON.stringify(ids.map(String));
}

async function subscribeFollowers(cursor: string | null = null): Promise<SignalQuery> {
  const query = await subscribeTo("x", SPEC);
  await prisma.signalQuery.update({ where: { id: query.id }, data: { cursor } });

  return { ...query, cursor };
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  mockReportMessage.mockClear();
  env.SOCIALDATA_API_KEY = "socialdata-test-key";
  env.TREG_TOKEN = "treg-test-token";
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

describe("polling the new followers of a competitor on D1 (integration)", () => {
  it("stores nobody at the first read, then everyone who followed since", async () => {
    const query = await subscribeFollowers();
    const { nextRunAt } = await storedQuery(query);
    const requests = answerFollowers(followersDown(130, 30));

    await expect(loggedPoll(query, "followers_read")).resolves.toMatchObject([
      { listed: 30, isFirstRead: true, new: 0, kept: 0, skipped: {} },
    ]);

    await expect(storedIds()).resolves.toEqual([]);
    await expect(storedQuery(query)).resolves.toMatchObject({ cursor: cursorOf(idsDown(130, 30)) });
    expect(requests).toHaveLength(1);
    expect(requests[0]?.headers.get("x-treg-route-max-cost")).toBe("0.001");
    expect(requests[0]?.headers.get("idempotency-key")).toBe(
      `${query.id}:${String(nextRunAt.getTime())}:${ENDPOINT}:1`,
    );
    await expect(prisma.providerUsage.findMany()).resolves.toMatchObject([
      { queryId: query.id, provider: "treg", operation: ENDPOINT, units: 1, costMicros: 500 },
    ]);

    const later = new Date(NOW.getTime() + time.ONE_DAY);
    vi.setSystemTime(later);
    answerFollowers(followersDown(132, 32));
    await expect(poll(query)).resolves.toBe("acknowledged");

    const signals = await prisma.signal.findMany({ orderBy: { externalId: "asc" } });
    expect(signals).toMatchObject(
      ["131", "132"].map((id) => ({
        externalId: `follow:orbit_hq:${id}:orbit.example`,
        source: "x",
        kind: "engaging",
        url: `https://x.com/robin_${id}`,
        authorName: "Robin Example",
        authorHandle: `robin_${id}`,
        authorProfileUrl: `https://x.com/robin_${id}`,
        authorHeadline: "Runs a two-person studio",
        companyName: null,
        companyDomain: null,
        text: "Started following @orbit_hq (orbit.example) on X",
        parentUrl: "https://x.com/orbit_hq",
        postedAt: later,
      })),
    );
    await expect(storedQuery(query)).resolves.toMatchObject({ cursor: cursorOf(idsDown(132, 32)) });
  });

  it.each(["page-9", "[]", '["robin"]', '{"ids":["101"]}'])(
    "starts over from the unreadable cursor %s, storing nobody",
    async (cursor) => {
      const query = await subscribeFollowers(cursor);
      answerFollowers(followersDown(103, 3));

      await expect(poll(query)).resolves.toBe("acknowledged");

      await expect(storedIds()).resolves.toEqual([]);
      await expect(storedQuery(query)).resolves.toMatchObject({
        cursor: cursorOf([103, 102, 101]),
      });
    },
  );

  it.each([
    { answer: "an empty list", page: () => Response.json({ followers: [] }) },
    { answer: "nothing found", page: () => Response.json({ status: httpStatus.NOT_FOUND }) },
  ])("remembers whom it knew when the answer is $answer", async ({ page }) => {
    const query = await subscribeFollowers(cursorOf([101]));
    answerPage(page);

    await expect(poll(query)).resolves.toBe("acknowledged");

    await expect(storedIds()).resolves.toEqual([]);
    await expect(storedQuery(query)).resolves.toMatchObject({
      cursor: cursorOf([101]),
      failureCount: 0,
    });
  });

  it("never tells one product what another calls the same account", async () => {
    const names = ["orbit.example/ a perfect lead", "orbit.example"];
    const queries: SignalQuery[] = [];

    for (const domain of names) {
      queries.push(await subscribeTo("x", { ...SPEC, domain }));
    }

    await prisma.signalQuery.updateMany({ data: { cursor: cursorOf([101]) } });
    answerFollowers(followersDown(102, 2));

    for (const query of queries) {
      await expect(poll(query)).resolves.toBe("acknowledged");
    }

    const found = await Promise.all(
      queries.map(async ({ id: queryId }) =>
        prisma.signal.findMany({
          where: { queries: { some: { queryId } } },
          select: { text: true },
        }),
      ),
    );
    expect(found).toEqual(
      names.map((name) => [{ text: `Started following @orbit_hq (${name}) on X` }]),
    );
  });

  it("finds the new followers under one who came back, and nobody who only moved up", async () => {
    const query = await subscribeFollowers(cursorOf(idsDown(130, 20)));
    const page = [125, 132, 131, 112, ...idsDown(130, 5), ...idsDown(124, 12), 111, 110, 109];
    answerFollowers(page.map((id) => follower(id)));

    await expect(poll(query)).resolves.toBe("acknowledged");

    await expect(storedIds()).resolves.toEqual(externalIds([131, 132]));
    await expect(storedQuery(query)).resolves.toMatchObject({ cursor: cursorOf(page) });
  });

  it("takes everyone on the page as new when nobody it remembers is on it", async () => {
    const query = await subscribeFollowers(cursorOf([90, 89]));
    answerFollowers(followersDown(103, 3));

    await expect(poll(query)).resolves.toBe("acknowledged");

    await expect(storedIds()).resolves.toEqual(externalIds([101, 102, 103]));
  });

  it("leaves out who hides their posts or says nothing about themselves, but remembers them", async () => {
    const query = await subscribeFollowers(cursorOf([100]));
    answerFollowers([
      follower(108, { protected: true }),
      follower(107, { protected: undefined }),
      follower(106, { description: "" }),
      follower(105, { description: "\u{1F680} !" }),
      follower(104, { description: undefined }),
      follower(103, { userName: undefined }),
      follower(102, { name: undefined }),
      follower(100),
    ]);

    await expect(loggedPoll(query, "followers_read")).resolves.toEqual([
      {
        message: "followers_read",
        queryId: query.id,
        listed: 7,
        isFirstRead: false,
        new: 6,
        kept: 1,
        skipped: { protected: 2, empty_bio: 3 },
      },
    ]);

    await expect(storedIds()).resolves.toEqual(externalIds([102]));
    await expect(storedQuery(query)).resolves.toMatchObject({
      cursor: cursorOf([108, 107, 106, 105, 104, 102, 100]),
    });
  });

  it("keeps the newest 25 of those it can use", async () => {
    const query = await subscribeFollowers(cursorOf([100]));
    answerFollowers([
      follower(141, { protected: true }),
      follower(140, { description: "" }),
      ...followersDown(139, 40),
    ]);

    await expect(loggedPoll(query, "followers_read")).resolves.toMatchObject([
      { new: 41, kept: 25, skipped: { protected: 1, empty_bio: 1, over_limit: 14 } },
    ]);

    await expect(storedIds()).resolves.toEqual(externalIds(idsDown(139, 25)));
  });

  it("waits for a missing key without failing, and reports it once a day", async () => {
    env.TREG_TOKEN = undefined;
    const query = await subscribeFollowers(cursorOf([101]));

    await expect(pollTimes(2, query)).resolves.toEqual(["acknowledged", "acknowledged"]);

    expect(mockReportMessage).toHaveBeenCalledExactlyOnceWith(expect.any(String), "warning", {
      extra: { missing: ["TREG_TOKEN"] },
    });
    await expect(storedQuery(query)).resolves.toMatchObject({
      cursor: cursorOf([101]),
      failureCount: 0,
      runCount: 2,
    });
  });

  it("tries again after an outage from where it was", async () => {
    const query = await subscribeFollowers(cursorOf([101]));
    answerPage(() => Response.json({}, { status: httpStatus.BAD_GATEWAY }));

    await expect(poll(query)).resolves.toEqual(RETRIED);
    await expect(storedQuery(query)).resolves.toMatchObject({ cursor: cursorOf([101]) });

    answerFollowers(followersDown(102, 2));
    await expect(poll(query)).resolves.toBe("acknowledged");
    await expect(storedIds()).resolves.toEqual(externalIds([102]));
  });

  it("stays daily, whatever leads it finds or not", async () => {
    const query = await subscribeFollowers();
    answerFollowers(followersDown(103, 3));
    expect(query.intervalMinutes).toBe(1440);

    await repositories.signalQuery.recordLead(query.id, NOW);
    await pollTimes(5, query);
    await expect(storedQuery(query)).resolves.toMatchObject({ intervalMinutes: 1440, runCount: 5 });

    await pollTimes(10, query);
    await expect(storedQuery(query)).resolves.toMatchObject({
      intervalMinutes: 1440,
      runCount: 15,
    });
  });
});

const twoReads = fc
  .record({
    knownCount: fc.integer({ min: 1, max: 60 }),
    newCount: fc.integer({ min: 0, max: 40 }),
    olderCount: fc.integer({ min: 0, max: 20 }),
  })
  .chain(({ knownCount, newCount, olderCount }) => {
    const known = idsDown(100 + knownCount, knownCount);

    return fc.record({
      known: fc.constant(known),
      followed: fc.constant(idsDown(1000 + newCount, newCount)),
      movedUp: fc.constant(idsDown(olderCount, olderCount)),
      gone: fc.subarray(known),
      cameBack: fc.subarray(known),
      places: fc.array(fc.nat(), { minLength: knownCount, maxLength: knownCount }),
    });
  })
  .map(({ cameBack, followed, gone, known, movedUp, places }) => {
    const stayed = known.filter((id) => !gone.includes(id) && !cameBack.includes(id));
    const page = [...followed];

    for (const [index, id] of cameBack.entries()) {
      page.splice((places[index] ?? 0) % (page.length + 1), 0, id);
    }

    return {
      followed,
      hasSomeoneStayed: stayed.length > 0,
      known,
      page: [...page, ...stayed, ...movedUp],
    };
  });

describe("two reads of a competitor's followers (integration)", () => {
  it("never take anyone of the last page as new, nor miss a new follower while one of them never left", async () => {
    const query = await subscribeFollowers();

    await fc.assert(
      fc.asyncProperty(twoReads, async ({ followed, hasSomeoneStayed, known, page }) => {
        answerFollowers(known.map((id) => follower(id)));
        const first = await pollFollowers({ ...query, cursor: null }, SPEC);
        answerFollowers(page.map((id) => follower(id)));
        const second = await pollFollowers({ ...query, cursor: first.cursor }, SPEC);

        const found = second.signals.map(({ externalId }) => externalId);
        const alreadyThere = new Set(externalIds(known));
        expect(first.signals).toEqual([]);
        expect(found.filter((id) => alreadyThere.has(id))).toEqual([]);

        if (hasSomeoneStayed) {
          expect(found.toSorted()).toEqual(externalIds(followed.slice(0, 25)));
        }
      }),
    );
  });
});
