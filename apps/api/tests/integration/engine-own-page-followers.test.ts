import { prisma, type Product, type SignalQuery } from "@huglead/db";
import { httpStatus, time } from "@huglead/shared/constants";
import fc from "fast-check";
import assert from "node:assert/strict";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { engineConstants } from "../../src/engine/constants.js";
import { signalSources } from "../../src/engine/sources/registry.js";
import { subscribeProduct } from "../../src/engine/subscriptions.js";
import { env } from "../../src/env.js";
import { jobDelays, sentJobs } from "../helpers/cloudflare-workers.js";
import { captureConsoleLines, loggedLines } from "../helpers/console-lines.js";
import { poll } from "../helpers/engine-poll.js";
import { deliverQueryJobs, resetEngine, storedQuery } from "../helpers/engine-source.js";
import { installFetchRoutes, routeFetch } from "../helpers/fetch-routes.js";
import { seedUnpaid, subscribePaying } from "../helpers/preview.js";

const { mockReportMessage } = vi.hoisted(() => ({ mockReportMessage: vi.fn() }));

vi.mock("../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/error-reporting.js")>()),
  reportError: vi.fn(),
  reportMessage: mockReportMessage,
}));

const NOW = new Date("2026-12-24T12:00:00.000Z");
const PAGE = "https://linkedin.com/company/orbit";
const API = "https://treg.to/call/leadsforge.linkedin.company.followers";
const JOB = "job-1";
const OPERATION = "own_accounts.page_followers";
const DEPARTMENTS = ["Engineering", "Marketing"];
const LEVELS = ["CXO", "Director", "Entry Level", "Entry Level Manager", "Senior"];

let product: Product;
let query: SignalQuery;

function follower(slug: string, data: object = {}) {
  return {
    personID: `person-${slug}`,
    name: "Kim Example",
    profileUrl: `https://www.linkedin.com/in/${slug}`,
    title: "Operations lead",
    companyName: "Tern Labs",
    location: "Porto, Portugal",
    isPremium: false,
    ...data,
  };
}

function emptyAnswer(): Response {
  return Response.json(
    {},
    { headers: { "X-Treg-Cost-Micro": "0", "X-Treg-Result-State": "empty" } },
  );
}

function answerFilters(): void {
  routeFetch(`${API}.filters.levels?`, async () => Response.json({ levels: LEVELS }));
  routeFetch(`${API}.filters.departments?`, async () =>
    Response.json({ departments: DEPARTMENTS }),
  );
}

function answerSearch(answer: () => Response = () => startedJob()): Request[] {
  const requests: Request[] = [];
  routeFetch(`${API}.search`, async (request) => {
    requests.push(request);
    return answer();
  });

  return requests;
}

function startedJob(): Response {
  return Response.json(
    { jobID: JOB, status: "in_progress", reservedCredits: 50, consumedCredits: 0 },
    { status: httpStatus.ACCEPTED, headers: { "X-Treg-Cost-Micro": "1225000" } },
  );
}

function answerStatus(status: string, consumedCredits: number | null = 0): Request[] {
  const requests: Request[] = [];
  routeFetch(`${API}.job.status?jobID=${JOB}`, async (request) => {
    requests.push(request);
    return Response.json(
      { jobID: JOB, status, consumedCredits },
      { headers: { "X-Treg-Cost-Micro": "0" } },
    );
  });

  return requests;
}

function answerResults(...results: object[]): Request[] {
  const requests: Request[] = [];
  routeFetch(`${API}.job.results?jobID=${JOB}&limit=50&offset=0`, async (request) => {
    requests.push(request);
    return Response.json({ results }, { headers: { "X-Treg-Cost-Micro": "0" } });
  });

  return requests;
}

function keysOf(requests: readonly Request[]): Set<string | null> {
  return new Set(requests.map(({ headers }) => headers.get("idempotency-key")));
}

async function collect(): Promise<void> {
  await deliverQueryJobs(signalSources);
}

async function moveTo(days: number): Promise<void> {
  const now = new Date(NOW.getTime() + days * time.ONE_DAY);
  vi.setSystemTime(now);
  await prisma.signalQuery.update({ where: { id: query.id }, data: { nextRunAt: now } });
}

async function setRound(round: number): Promise<void> {
  const cursor = JSON.stringify({ job: null, lastStartedAt: null, round });
  await prisma.signalQuery.update({ where: { id: query.id }, data: { cursor } });
}

async function bought() {
  return prisma.providerUsage.findMany({
    where: { operation: OPERATION },
    select: { costMicros: true, units: true },
  });
}

async function seedPage(): Promise<void> {
  await resetEngine();
  product = await seedUnpaid({
    ownAccounts: { companyLinkedinUrl: PAGE, confirmed: ["companyLinkedinUrl"] },
  });
  await subscribePaying(product.organizationId);
  ({ query } = await subscribeProduct({
    kind: "engaging_own",
    origin: "own",
    product,
    source: "linkedin",
    spec: { type: "own_page_followers", productId: product.id, linkedinUrl: PAGE },
  }));
  sentJobs.length = 0;
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  mockReportMessage.mockClear();
  env.TREG_TOKEN = "treg-test-token";
  installFetchRoutes();
  answerFilters();
  await seedPage();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

afterAll(async () => {
  await resetEngine();
  await prisma.$disconnect();
});

describe("the followers of an own LinkedIn page on D1 (integration)", () => {
  it("are bought by one job for at most 50 leaders, checked for free until it ends", async () => {
    const searches = answerSearch();
    const checks = answerStatus("in_progress");

    await expect(poll(query)).resolves.toBe("acknowledged");

    const [search] = searches;
    assert.ok(search !== undefined);
    await expect(search.json()).resolves.toEqual({
      linkedinUrl: PAGE,
      limit: 50,
      levels: ["CXO", "Director"],
      clientRequestID: expect.any(String),
    });
    expect(search.headers.get("x-treg-route-max-cost")).toBe("1.23");
    await expect(bought()).resolves.toEqual([{ costMicros: 1_230_000, units: 0 }]);
    expect(sentJobs).toEqual([{ type: "query.collect", queryId: query.id, externalRunId: JOB }]);
    const [check] = sentJobs;
    assert.ok(check !== undefined);
    expect(jobDelays.get(check)).toBe(60);

    await collect();
    vi.setSystemTime(NOW.getTime() + time.ONE_MINUTE);
    await collect();
    expect(checks).toHaveLength(2);
    expect(keysOf(checks).size).toBe(2);

    answerStatus("completed", 2);
    answerResults(
      follower("kim-example"),
      follower("lee-example", { companyName: "", location: null, title: null }),
      { name: "No profile" },
    );
    expect(loggedLines(await captureConsoleLines(collect), "followers_read")).toEqual([
      { message: "followers_read", queryId: query.id, bought: 2, kept: 2 },
    ]);

    await expect(prisma.signal.findMany({ orderBy: { externalId: "asc" } })).resolves.toMatchObject(
      [
        {
          externalId: `page_follow:https://linkedin.com/in/kim-example:own:${product.id}`,
          kind: "engaging_own",
          source: "linkedin",
          authorHeadline: "Operations lead at Tern Labs",
          authorName: "Kim Example",
          companyName: "Tern Labs",
          text: "Follows your company page on LinkedIn\n\nBased in Porto, Portugal.",
        },
        { authorHeadline: null, text: "Follows your company page on LinkedIn" },
      ],
    );
    await expect(bought()).resolves.toEqual([{ costMicros: 49_200, units: 2 }]);
    expect(sentJobs.filter(({ type }) => type === "query.collect")).toEqual([]);
    expect(searches).toHaveLength(1);
  });

  it("come from the next group of seniority a month later, never earlier", async () => {
    const searches = answerSearch();
    answerStatus("completed", 0);
    answerResults();
    await poll(query);
    await collect();

    await moveTo(30);
    await poll(query);
    expect(searches).toHaveLength(1);

    await moveTo(31);
    await poll(query);
    await expect(searches[1]?.json()).resolves.toMatchObject({ levels: ["Entry Level Manager"] });
  });

  it.each([
    { round: 2, group: { levels: ["Entry Level", "Senior"] } },
    { round: 3, group: { levels: ["CXO", "Director"], departments: ["Engineering"] } },
    { round: 7, group: { levels: ["Entry Level Manager"], departments: ["Marketing"] } },
    { round: 9, group: { levels: ["CXO", "Director"], departments: ["Engineering"] } },
  ])(
    "come from one department at a time once each seniority was asked for: round $round",
    async ({ group, round }) => {
      const searches = answerSearch();
      await setRound(round);

      await poll(query);

      await expect(searches[0]?.json()).resolves.toEqual({
        linkedinUrl: PAGE,
        limit: 50,
        clientRequestID: expect.any(String),
        ...group,
      });
    },
  );

  it("come from the whole group again when no department is known", async () => {
    routeFetch(`${API}.filters.departments?`, async () => emptyAnswer());
    const searches = answerSearch();
    await setRound(3);

    await poll(query);

    await expect(searches[0]?.json()).resolves.not.toHaveProperty("departments");
  });

  it("end at no cost and without a warning when the group is empty, and the next one follows", async () => {
    const searches = answerSearch();
    answerStatus("no_results", 0);
    const results = answerResults(follower("kim-example"));
    await poll(query);

    await collect();

    expect(sentJobs).toEqual([]);
    expect(results).toHaveLength(0);
    expect(mockReportMessage).not.toHaveBeenCalled();
    await expect(bought()).resolves.toEqual([{ costMicros: 0, units: 0 }]);

    await moveTo(31);
    await poll(query);
    await expect(searches[1]?.json()).resolves.toMatchObject({ levels: ["Entry Level Manager"] });
  });

  it.each([
    ["the connection broke", new Error("connection lost")],
    ["the gateway failed", Response.json({}, { status: httpStatus.BAD_GATEWAY })],
    ["the answer named no job", Response.json({})],
  ])(
    "are asked for again only by a retry of the same run when %s and nobody knows what was sold",
    async (_case, answer) => {
      const searches = answerSearch(() => {
        if (answer instanceof Error) {
          throw answer;
        }

        return answer.clone();
      });

      await poll(query);
      await poll(query);
      await moveTo(2);
      await expect(poll(query)).resolves.toBe("acknowledged");

      expect(searches).toHaveLength(2);
      expect(keysOf(searches).size).toBe(1);
      await expect(bought()).resolves.toEqual([
        { costMicros: 1_230_000, units: expect.any(Number) },
      ]);
    },
  );

  it.each([
    ["a refusal", Response.json({}, { status: httpStatus.PAYMENT_REQUIRED })],
    ["an empty answer", emptyAnswer()],
  ])("are asked for again the next day after %s that sold nothing", async (_case, answer) => {
    routeFetch(`${API}.filters.levels?`, async () => emptyAnswer());
    answerSearch(() => answer.clone());
    await poll(query);
    const searches = answerSearch();

    await moveTo(2);
    await expect(poll(query)).resolves.toBe("acknowledged");

    expect(searches).toHaveLength(1);
  });

  it("are read though the month's ceiling of the other reads is reached", async () => {
    const { monthlyMaxMicros: costMicros, operation } = engineConstants.ownAccounts.reads;
    await prisma.providerUsage.create({
      data: { costMicros, operation, productId: product.id, provider: "treg", units: 1 },
    });
    answerSearch();
    answerStatus("completed", 1);
    answerResults(follower("kim-example"));

    await poll(query);
    await collect();

    await expect(prisma.signal.count()).resolves.toBe(1);
  });

  it("are given up a day later when the finished job cannot be read, not earlier", async () => {
    answerSearch();
    answerStatus("completed", 1);
    const results = answerResults({ name: "No profile" });
    await poll(query);

    await collect();
    expect((await storedQuery(query)).cursor).toContain(JOB);

    await moveTo(1);
    await poll(query);
    await collect();

    expect(results).toHaveLength(2);
    expect((await storedQuery(query)).cursor).toContain('"job":null');
    await expect(bought()).resolves.toEqual([{ costMicros: 24_600, units: 1 }]);
  });

  it("keep the whole price when a finished job names no cost, and may be nobody", async () => {
    answerSearch();
    answerStatus("completed", null);
    routeFetch(`${API}.job.results?jobID=${JOB}&limit=50&offset=0`, async () => emptyAnswer());
    await poll(query);

    await collect();

    await expect(prisma.signal.count()).resolves.toBe(0);
    await expect(bought()).resolves.toEqual([{ costMicros: 1_230_000, units: 0 }]);
    expect((await storedQuery(query)).cursor).toContain('"round":1');
  });

  it("are given up a day later when the provider no longer knows the job", async () => {
    answerSearch();
    routeFetch(`${API}.job.status?jobID=${JOB}`, async () => emptyAnswer());
    await poll(query);
    await collect();
    expect((await storedQuery(query)).cursor).toContain(JOB);

    vi.setSystemTime(NOW.getTime() + time.ONE_DAY);
    await collect();
    expect((await storedQuery(query)).cursor).toContain('"job":null');
  });

  it.each([
    ["failed", 0, 0, 0],
    ["in_progress", 0, 1, 1_230_000],
  ])(
    "are given up when the job stays %s, at what it cost",
    async (status, consumed, days, costMicros) => {
      answerSearch();
      answerStatus(status, consumed);
      const results = answerResults(follower("kim-example"));
      await poll(query);
      await moveTo(days);

      await collect();

      expect(results).toHaveLength(0);
      expect(sentJobs).toEqual([]);
      expect(mockReportMessage).toHaveBeenCalledOnce();
      await expect(bought()).resolves.toEqual([{ costMicros, units: 0 }]);
      expect((await storedQuery(query)).cursor).toContain('"job":null');
    },
  );

  it("are not read once the account is removed", async () => {
    answerSearch();
    const checks = answerStatus("completed", 1);
    await poll(query);
    await prisma.product.update({ where: { id: product.id }, data: { ownAccounts: {} } });

    await collect();

    expect(checks).toHaveLength(0);
    await expect(prisma.signal.count()).resolves.toBe(0);
  });

  it("are paid for at most once in 30 days, whatever happens in whatever order", async () => {
    const steps = fc.array(
      fc.constantFrom(
        "poll",
        "collect",
        "repeat",
        "end",
        "lose answers",
        "remove account",
        "add account",
        "next day",
      ),
      { maxLength: 20 },
    );

    await fc.assert(
      fc.asyncProperty(steps, async (happening) => {
        await seedPage();
        await moveTo(0);
        const { id, ownAccounts } = product;
        const setAccounts = async (accounts: object) =>
          prisma.product.update({ where: { id }, data: { ownAccounts: accounts } });
        let areAnswersLost = false;
        let day = 0;
        const searches = answerSearch(() => {
          if (areAnswersLost) {
            throw new Error("connection lost");
          }

          return startedJob();
        });
        answerStatus("in_progress");
        answerResults(follower("kim-example"));

        for (const step of happening) {
          switch (step) {
            case "poll":
              await poll(query);
              break;
            case "collect":
              await collect();
              break;
            case "repeat":
              sentJobs.push({ type: "query.collect", queryId: query.id, externalRunId: JOB });
              break;
            case "end":
              answerStatus("completed", 50);
              break;
            case "lose answers":
              areAnswersLost = true;
              break;
            case "remove account":
              await setAccounts({});
              break;
            case "add account":
              await setAccounts(ownAccounts);
              break;
            case "next day":
              day += 1;
              await moveTo(day);
              break;
          }
        }

        expect(keysOf(searches).size).toBeLessThanOrEqual(1);
      }),
      { numRuns: 25 },
    );
  }, 90_000);
});
