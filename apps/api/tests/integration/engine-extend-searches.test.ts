import { prisma, repositories, type SignalSource } from "@huglead/db";
import { httpStatus, time } from "@huglead/shared/constants";
import fc from "fast-check";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { consumeEngineBatch } from "../../src/engine/consumer.js";
import type { EngineMessageOf } from "../../src/engine/messages.js";
import { BUYER_SOURCES } from "../../src/engine/profile/searches.js";
import { subscribeProduct } from "../../src/engine/subscriptions.js";
import { env } from "../../src/env.js";
import { jobDelays, sentJobs } from "../helpers/cloudflare-workers.js";
import { serveDurableObjects } from "../helpers/durable-objects.js";
import { batchOf, delivery, outcomes } from "../helpers/engine-batch.js";
import { seedLead, seedLeads } from "../helpers/engine-leads.js";
import { answerModel, vendorFailure } from "../helpers/engine-profile.js";
import {
  newSignal,
  phraseQuery,
  resetEngine,
  seedReadySubscriber,
  type Subscriber,
} from "../helpers/engine-source.js";
import { installFetchRoutes } from "../helpers/fetch-routes.js";

const { mockReportError, mockReportMessage } = vi.hoisted(() => {
  process.env.CONTEXT_DEV_API_KEY = "context-test-key";
  return { mockReportError: vi.fn(), mockReportMessage: vi.fn() };
});

vi.mock("../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/error-reporting.js")>()),
  reportError: mockReportError,
  reportMessage: mockReportMessage,
}));

type RoundJob = EngineMessageOf<"searches.extend">;
type SearchState = "dead" | "lead" | "not_run" | "ungraded";

interface SearchSeed {
  graded?: number;
  phrase: string;
  source?: SignalSource;
  state?: SearchState;
}

const DAILY_ALARM_MICROS = 25_000_000;
const RETRIED = { retryAfterSeconds: 30 };

let product: Subscriber;

async function addSearches(seeds: readonly SearchSeed[]): Promise<string[]> {
  const { id: productId, organizationId } = product;
  const now = new Date();
  const searches = seeds.map(({ graded = 5, phrase, source = "reddit", state = "dead" }) => ({
    graded,
    phrase,
    queryId: randomUUID(),
    signalId: randomUUID(),
    source,
    state,
  }));
  const ungraded = searches.filter(({ state }) => state === "ungraded");

  await prisma.signalQuery.createMany({
    data: searches.map(({ phrase, queryId: id, source, state }) => ({
      id,
      fingerprint: `${source}:${id}`,
      source,
      kind: source === "web" ? "hiring" : "asking",
      spec: { type: "phrase", phrase },
      intervalMinutes: 180,
      nextRunAt: now,
      lastRunAt: state === "not_run" ? null : now,
    })),
  });
  await prisma.productQuery.createMany({
    data: searches.map(({ graded, queryId, state }) => ({
      productId,
      queryId,
      organizationId,
      gradedCount: graded,
      leadCount: state === "lead" ? 1 : 0,
    })),
  });
  await prisma.signal.createMany({
    data: ungraded.map(({ signalId: id, source }) => ({ ...newSignal(id), id, source })),
  });
  await prisma.signalGrade.createMany({
    data: ungraded.map(({ queryId, signalId }) => ({
      productId,
      queryId,
      signalId,
      organizationId,
    })),
  });

  return searches.map(({ queryId }) => queryId);
}

async function addSearch(phrase: string, seed: Omit<SearchSeed, "phrase"> = {}): Promise<string> {
  const [queryId = ""] = await addSearches([{ ...seed, phrase }]);
  return queryId;
}

function planOf(phrases: Partial<Record<SignalSource, string[]>>) {
  const searches = (source: SignalSource, kind: string) =>
    (phrases[source] ?? []).map((phrase) => ({ phrase, kind }));

  return {
    reddit: searches("reddit", "asking"),
    x: searches("x", "asking"),
    linkedin: searches("linkedin", "asking"),
    web: searches("web", "hiring"),
  };
}

function plannerAnswers(answer: unknown): Request[] {
  return answerModel({}, async (input) => (typeof answer === "function" ? answer(input) : answer));
}

function roundJob(queryIds: string[], round = 2): RoundJob {
  return { type: "searches.extend", productId: product.id, round, queryIds };
}

async function deliver(...jobs: RoundJob[]): Promise<unknown[]> {
  sentJobs.length = 0;
  outcomes.clear();
  await consumeEngineBatch(batchOf(...jobs.map((job) => delivery(randomUUID(), job))));

  return [...outcomes.values()];
}

function nextRounds(): RoundJob[] {
  return sentJobs.filter((job) => job.type === "searches.extend");
}

async function liveSearches(source?: SignalSource): Promise<string[]> {
  const subscriptions = await repositories.productQuery.listByProductId(product.id);

  return subscriptions
    .filter(
      ({ droppedAt, query }) =>
        droppedAt === null && (source === undefined || query.source === source),
    )
    .flatMap(({ query: { spec } }) => {
      const domains = "domain" in spec ? [spec.domain] : [];
      return spec.type === "phrase" ? [spec.phrase] : domains;
    })
    .toSorted();
}

async function queryIdOf(phrase: string): Promise<string> {
  const subscriptions = await repositories.productQuery.listByProductId(product.id);
  const found = subscriptions.find(
    ({ query: { spec } }) => spec.type === "phrase" && spec.phrase === phrase,
  );

  if (found === undefined) {
    throw new Error(`Nothing searches for ${phrase}`);
  }

  return found.queryId;
}

beforeEach(async () => {
  mockReportError.mockClear();
  mockReportMessage.mockClear();
  env.OPENROUTER_API_KEY = "openrouter-test-key";
  installFetchRoutes();
  await resetEngine();
  product = await seedReadySubscriber("acme");
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

afterAll(async () => {
  await resetEngine();
  await prisma.$disconnect();
});

describe("a further round of searches on D1 (integration)", () => {
  it("swaps the searches that brought no lead, those with the most posts first, and leaves all others", async () => {
    const own = [
      await addSearch("dead few posts", { graded: 3 }),
      await addSearch("dead most posts", { graded: 40 }),
      await addSearch("dead many posts", { graded: 12 }),
      await addSearch("with lead", { state: "lead" }),
      await addSearch("not graded", { state: "ungraded" }),
      await addSearch("not run", { state: "not_run" }),
      await addSearch("dead x", { source: "x" }),
      await addSearch("dead linkedin", { source: "linkedin" }),
    ];
    const founders = ["one", "two", "three", "four", "five"].map((name) => `founder ${name}`);

    for (const phrase of founders) {
      await addSearch(phrase);
    }

    await addSearch("web news", { source: "web" });
    const rivalNamed = (name: string) => ({
      name,
      domain: `${name.toLowerCase()}.example`,
      linkedinUrl: `https://a.example/${name}`,
      xHandle: null,
    });
    const rival = rivalNamed("Rival");
    const dropped = rivalNamed("Gone");
    const watch = async ({ domain, linkedinUrl }: typeof rival) => {
      const { query } = await subscribeProduct({
        product,
        source: "linkedin",
        kind: "engaging",
        spec: { type: "competitor", domain, linkedinUrl },
      });
      return query.id;
    };
    await prisma.signalQuery.update({
      where: { id: await watch(rival) },
      data: { lastRunAt: new Date() },
    });
    await repositories.productQuery.drop({
      now: new Date(),
      productId: product.id,
      queryId: await watch(dropped),
    });
    await repositories.product.update(product.id, {
      competitors: [rival, rivalNamed("Twin"), dropped],
    });
    const planner = plannerAnswers(
      planOf({
        reddit: ["fresh first", "fresh second"],
        linkedin: ["fresh post", "fresh spare"],
        web: ["fresh news"],
      }),
    );

    await expect(deliver(roundJob(own))).resolves.toEqual(["acknowledged"]);

    expect(planner).toHaveLength(1);
    const kept = ["with lead", "not graded", "not run", "dead few posts", "dead x"];
    const added = ["fresh first", "fresh second", "fresh post"];
    await expect(liveSearches()).resolves.toEqual(
      [...kept, ...added, ...founders, "web news", rival.domain].toSorted(),
    );
    const newIds = await Promise.all(added.map(queryIdOf));
    const polled = sentJobs.flatMap((job) => (job.type === "query.poll" ? [job.queryId] : []));
    expect(polled.toSorted()).toEqual(newIds.slice(0, 2).toSorted());
    await expect(
      prisma.productQuery.count({ where: { queryId: { in: newIds }, origin: "planned" } }),
    ).resolves.toBe(added.length);
    const [next, ...more] = nextRounds();
    expect(more).toEqual([]);
    expect(next).toMatchObject({ productId: product.id, round: 3 });
    expect(next?.queryIds.toSorted()).toEqual(
      [...(await Promise.all(kept.map(queryIdOf))), ...newIds].toSorted(),
    );
    expect(next === undefined ? undefined : jobDelays.get(next)).toBe(120);
  });

  it("is the last one when it is the third", async () => {
    const own = [
      await addSearch("dead one"),
      await addSearch("still running", { state: "not_run" }),
    ];
    plannerAnswers(planOf({ reddit: ["fresh one"] }));

    await expect(deliver(roundJob(own, 3))).resolves.toEqual(["acknowledged"]);

    await expect(liveSearches()).resolves.toEqual(["fresh one", "still running"]);
    expect(nextRounds()).toEqual([]);
    await expect(deliver(roundJob(own, 4))).resolves.toEqual(["acknowledged"]);
    expect(mockReportMessage).toHaveBeenCalledExactlyOnceWith(
      "Engine job dropped: invalid body",
      "warning",
      expect.anything(),
    );
  });

  it.each<[string, () => Promise<unknown>]>([
    [
      "the product has 10 leads, some in preparation",
      async () => {
        await seedLeads(product, 4, "ready");
        await seedLeads(product, 6, "new");
      },
    ],
    ["the product is paused", () => repositories.product.update(product.id, { status: "paused" })],
    [
      "the product is built again",
      () => repositories.product.update(product.id, { status: "building" }),
    ],
    ["the product is gone", () => prisma.product.delete({ where: { id: product.id } })],
    [
      "the daily spend alarm is on",
      () =>
        repositories.providerUsage.create({
          provider: "apify",
          operation: "posts",
          units: 1,
          costMicros: DAILY_ALARM_MICROS,
        }),
    ],
  ])("does nothing when %s", async (_reason, change) => {
    const own = [await addSearch("dead one")];
    const planner = plannerAnswers(planOf({ reddit: ["fresh one"] }));
    await change();
    const before = await liveSearches();

    await expect(deliver(roundJob(own))).resolves.toEqual(["acknowledged"]);

    expect(planner).toEqual([]);
    await expect(liveSearches()).resolves.toEqual(before);
    expect(sentJobs).toEqual([]);
  });

  it("plans nothing for an organization that stopped paying", async () => {
    const own = [await addSearch("dead one")];
    const planner = plannerAnswers(planOf({ reddit: ["fresh one"] }));
    await prisma.organizationSubscription.update({
      where: { organizationId: product.organizationId },
      data: { status: "canceled" },
    });

    await deliver(roundJob(own, 3));

    expect(planner).toEqual([]);
    await expect(liveSearches()).resolves.toEqual(["dead one"]);
    expect(sentJobs).toEqual([]);
  });

  it("goes on with 9 leads, a rejected one and one from engagement, and stops when the tenth comes while it plans", async () => {
    const own = [await addSearch("dead one")];
    await seedLeads(product, 9, "contacted");
    await seedLeads(product, 1, "rejected");
    await seedLead(product, { signal: { kind: "engaging", source: "linkedin" } });
    plannerAnswers(async () => {
      await seedLeads(product, 1, "new");
      return planOf({ reddit: ["fresh one"] });
    });

    await deliver(roundJob(own));
    await expect(liveSearches()).resolves.toEqual(["dead one"]);
    expect(sentJobs).toEqual([]);

    await prisma.lead.deleteMany({ where: { status: "new", topSignalId: null } });
    serveDurableObjects();
    plannerAnswers(planOf({ reddit: ["fresh one"] }));
    await deliver(roundJob(own));
    await expect(liveSearches()).resolves.toEqual(["fresh one"]);
  });

  it("only waits for searches that are not finished, and ends when all have leads", async () => {
    const lead = await addSearch("with lead", { state: "lead" });
    const waiting = await addSearch("not graded", { state: "ungraded" });
    const planner = plannerAnswers(planOf({ reddit: ["fresh one"] }));

    await deliver(roundJob([lead, waiting]));
    expect(sentJobs).toEqual([roundJob([lead, waiting], 3)]);

    serveDurableObjects();
    await deliver(roundJob([lead]));
    expect(sentJobs).toEqual([]);
    expect(planner).toEqual([]);
  });

  it("keeps every search and ends when the planner finds nothing new", async () => {
    const own = [await addSearch("dead one"), await addSearch("not run", { state: "not_run" })];
    plannerAnswers(planOf({ reddit: ["one, dead"], x: ["fresh elsewhere"] }));

    await expect(deliver(roundJob(own))).resolves.toEqual(["acknowledged"]);

    await expect(liveSearches()).resolves.toEqual(["dead one", "not run"]);
    expect(sentJobs).toEqual([]);
  });

  it("happens once when its job arrives twice at once and again hours later", async () => {
    const own = [
      await addSearch("dead most posts", { graded: 9 }),
      await addSearch("dead few posts", { graded: 2 }),
    ];
    const planner = plannerAnswers(planOf({ reddit: ["fresh one"] }));

    await expect(deliver(roundJob(own), roundJob(own))).resolves.toEqual([
      "acknowledged",
      "acknowledged",
    ]);
    expect(planner).toHaveLength(1);
    expect(nextRounds()).toHaveLength(1);

    vi.useFakeTimers({ now: Date.now() + 5 * time.ONE_HOUR, toFake: ["Date"] });
    await expect(deliver(roundJob(own))).resolves.toEqual(["acknowledged"]);
    expect(planner).toHaveLength(1);
    expect(sentJobs).toEqual([]);
    await expect(liveSearches()).resolves.toEqual(["dead few posts", "fresh one"]);
  });

  it("loses no search when the planner fails, and runs when the queue tries again", async () => {
    const own = [await addSearch("dead one")];
    plannerAnswers(vendorFailure(httpStatus.SERVICE_UNAVAILABLE, "INTERNAL_ERROR"));

    await expect(deliver(roundJob(own))).resolves.toEqual([RETRIED]);
    await expect(liveSearches()).resolves.toEqual(["dead one"]);
    expect(sentJobs).toEqual([]);

    plannerAnswers(planOf({ reddit: ["fresh one"] }));
    await expect(deliver(roundJob(own))).resolves.toEqual(["acknowledged"]);
    await expect(liveSearches()).resolves.toEqual(["fresh one"]);
  });

  it("reports a missing model key and ends the round", async () => {
    env.OPENROUTER_API_KEY = undefined;
    const own = [await addSearch("dead one")];

    await expect(deliver(roundJob(own))).resolves.toEqual(["acknowledged"]);

    expect(mockReportMessage).toHaveBeenCalledExactlyOnceWith(expect.any(String), "warning", {
      extra: { missing: ["OPENROUTER_API_KEY"] },
    });
    await expect(liveSearches()).resolves.toEqual(["dead one"]);
    expect(sentJobs).toEqual([]);
  });

  it("has at most one search more after a crash between two swaps, and the next round goes on", async () => {
    const own = [await addSearch("dead one"), await addSearch("dead two")];
    const lost = new Error("D1 lost");
    plannerAnswers(planOf({ reddit: ["fresh one", "fresh two"] }));
    vi.spyOn(repositories.productQuery, "drop").mockRejectedValueOnce(lost);

    await expect(deliver(roundJob(own))).resolves.toEqual(["acknowledged"]);
    expect(mockReportError).toHaveBeenCalledExactlyOnceWith(lost, {
      extra: { productId: product.id, round: 2 },
    });
    await expect(liveSearches()).resolves.toEqual(["dead one", "dead two", "fresh one"]);
    const next = nextRounds();
    expect(next).toEqual([roundJob([...own, await queryIdOf("fresh one")], 3)]);

    plannerAnswers(planOf({ reddit: ["fresh one", "fresh three", "fresh four"] }));
    await expect(deliver(...next)).resolves.toEqual(["acknowledged"]);
    await expect(liveSearches()).resolves.toEqual(["fresh four", "fresh one", "fresh three"]);
  });

  it("is tried again after a crash between two swaps when no round follows", async () => {
    const own = [await addSearch("dead one"), await addSearch("dead two")];
    plannerAnswers(planOf({ reddit: ["fresh one", "fresh two"] }));
    vi.spyOn(repositories.productQuery, "drop").mockRejectedValueOnce(new Error("D1 lost"));

    await expect(deliver(roundJob(own, 3))).resolves.toEqual([RETRIED]);

    expect(nextRounds()).toEqual([]);
  });

  it("keeps a phrase the founder adds, and a search that finds a lead, while it plans", async () => {
    const own = [await addSearch("dead one"), await addSearch("dead two", { graded: 9 })];
    plannerAnswers(async () => {
      await subscribeProduct(phraseQuery(product, "fresh one"));
      await repositories.productQuery.recordGrades({
        graded: 0,
        leads: 1,
        now: new Date(),
        productId: product.id,
        queryId: await queryIdOf("dead two"),
      });
      return planOf({ reddit: ["fresh one", "fresh two"] });
    });

    await deliver(roundJob(own));

    await expect(liveSearches()).resolves.toEqual([
      "dead one",
      "dead two",
      "fresh one",
      "fresh two",
    ]);
    const [next] = nextRounds();
    expect(next?.queryIds).not.toContain(await queryIdOf("fresh one"));
  });

  it("never leaves a source with fewer or more searches than before", async () => {
    const states = fc.array(
      fc.constantFrom<SearchState>("dead", "dead", "lead", "not_run", "ungraded"),
      { maxLength: 3 },
    );
    const perSource = <T>(value: fc.Arbitrary<T>) =>
      fc.record({ reddit: value, x: value, linkedin: value });

    await fc.assert(
      fc.asyncProperty(perSource(states), perSource(fc.nat(4)), async (searches, planned) => {
        product = await seedReadySubscriber("acme");
        const run = randomUUID().slice(0, 8);
        const own = await addSearches(
          BUYER_SOURCES.flatMap((source) =>
            searches[source].map((state, index) => ({
              phrase: `${run} own ${String(index)}`,
              source,
              state,
            })),
          ),
        );

        const newPhrases = (count: number) =>
          Array.from({ length: count }, (_, index) => `${run} fresh ${String(index)}`);
        plannerAnswers(
          planOf({
            reddit: newPhrases(planned.reddit),
            x: newPhrases(planned.x),
            linkedin: newPhrases(planned.linkedin),
          }),
        );

        await deliver(roundJob(["search-gone", ...own]));

        for (const source of BUYER_SOURCES) {
          const live = await liveSearches(source);
          const dead = searches[source].filter((state) => state === "dead").length;
          const fresh = live.filter((phrase) => phrase.includes("fresh"));
          expect(live).toHaveLength(searches[source].length);
          expect(fresh).toHaveLength(Math.min(dead, planned[source]));
        }
      }),
      { numRuns: 5 },
    );
  });
});
