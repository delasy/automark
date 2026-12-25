import { prisma, type ProductQueryWithQuery, repositories } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dispatchDueQueries } from "../../src/engine/dispatcher.js";
import type { planSearches } from "../../src/engine/profile/plan-searches.js";
import { competitorSearches } from "../../src/engine/profile/searches.js";
import { replaceDeadSearches, restartClocks } from "../../src/engine/replace-searches.js";
import { subscribeProduct } from "../../src/engine/subscriptions.js";
import { sentJobs } from "../helpers/cloudflare-workers.js";
import {
  memorySource,
  phraseQuery,
  resetEngine,
  seedReadySubscriber,
  type Subscriber,
} from "../helpers/engine-source.js";

const { mockReportError, mockReportMessage } = vi.hoisted(() => ({
  mockReportError: vi.fn(),
  mockReportMessage: vi.fn(),
}));

vi.mock("../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/error-reporting.js")>()),
  reportError: mockReportError,
  reportMessage: mockReportMessage,
}));

const START = new Date("2026-06-01T00:00:00.000Z");
const { sources } = memorySource();

function day(days: number, laterMs = 0): Date {
  return new Date(START.getTime() + days * time.ONE_DAY + laterMs);
}

function plannerOf(...phrases: string[]) {
  return vi.fn<typeof planSearches>(async () =>
    phrases.map((phrase) => ({
      source: "reddit",
      kind: "asking",
      spec: { type: "phrase", phrase },
    })),
  );
}

async function watch(product: Subscriber, phrase: string, since = START): Promise<string> {
  const { query } = await subscribeProduct(phraseQuery(product, phrase), since, sources);
  return query.id;
}

async function watchRival(product: Subscriber): Promise<void> {
  const searches = competitorSearches({
    name: "Rival",
    domain: "rival.example",
    linkedinUrl: "https://a.example/rival",
    xHandle: "rival",
  });

  for (const search of searches) {
    await subscribeProduct({ ...search, product }, START, sources);
  }
}

async function findLead(product: Subscriber, queryId: string, now: Date): Promise<void> {
  await repositories.productQuery.recordGrades({
    graded: 1,
    leads: 1,
    now,
    productId: product.id,
    queryId,
  });
}

async function replaceAt(now: Date, plan: typeof planSearches): Promise<void> {
  await prisma.signalQuery.updateMany({ data: { lastRunAt: now } });
  await replaceDeadSearches(now, sources, plan);
}

function phrasesOf(subscriptions: readonly ProductQueryWithQuery[]): string[] {
  return subscriptions
    .flatMap(({ droppedAt, query: { spec } }) =>
      droppedAt === null && spec.type === "phrase" ? [spec.phrase] : [],
    )
    .toSorted();
}

async function watched({ id }: Subscriber): Promise<string[]> {
  return phrasesOf(await repositories.productQuery.listByProductId(id));
}

function plannedProducts(plan: ReturnType<typeof plannerOf>): string[] {
  return plan.mock.calls.map(([{ id }]) => id);
}

beforeEach(async () => {
  mockReportError.mockClear();
  mockReportMessage.mockClear();
  await resetEngine();
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await resetEngine();
  await prisma.$disconnect();
});

describe("replacing dead searches on D1 (integration)", () => {
  it("swaps them for a new plan after a week, and the next tick stops those nobody else has", async () => {
    const founder = await seedReadySubscriber("founder");
    const other = await seedReadySubscriber("other");
    const dead = await watch(founder, "orbit dead");
    await watch(founder, "orbit shared");
    await watch(other, "orbit shared", day(1));
    await findLead(founder, await watch(founder, "orbit lead"), day(0, 1));
    const gone = await watch(founder, "orbit gone");
    await repositories.productQuery.drop({ now: day(2), productId: founder.id, queryId: gone });
    const plan = plannerOf("orbit first", "orbit second");

    await replaceAt(day(7, -1), plan);
    expect(plan).not.toHaveBeenCalled();

    sentJobs.length = 0;
    await replaceAt(day(7), plan);

    expect(plannedProducts(plan)).toEqual([founder.id]);
    const given = plan.mock.calls[0]?.[1] ?? [];
    expect(given).toHaveLength(4);
    expect(phrasesOf(given)).toEqual(["orbit lead"]);
    await expect(watched(founder)).resolves.toEqual(["orbit first", "orbit lead", "orbit second"]);
    await expect(watched(other)).resolves.toEqual(["orbit shared"]);
    const added = await prisma.signalQuery.findMany({
      where: { nextRunAt: day(7, 3 * time.ONE_HOUR) },
    });
    expect(added).toHaveLength(2);
    expect(sentJobs).toHaveLength(2);
    expect(sentJobs).toEqual(
      expect.arrayContaining(added.map(({ id }) => ({ type: "query.poll", queryId: id }))),
    );

    await dispatchDueQueries(day(7, time.ONE_MINUTE), sources);
    const stopped = await prisma.signalQuery.findMany({ where: { status: "stopped" } });
    expect(stopped.map(({ id }) => id).toSorted()).toEqual([dead, gone].toSorted());
  });

  it("takes two products per tick, and plans a failed one again a day later with its searches kept", async () => {
    const [failing, second, third] = [
      await seedReadySubscriber("failing"),
      await seedReadySubscriber("second"),
      await seedReadySubscriber("third"),
    ];
    await watch(failing, "orbit failing");
    await watch(second, "orbit second", day(1));
    await watch(third, "orbit third", day(2));
    const failure = new Error("model unavailable");
    const answer = plannerOf("orbit fresh");
    const plan = vi.fn<typeof planSearches>(async (...input) => {
      if (input[0].id === failing.id) {
        throw failure;
      }

      return answer(...input);
    });

    await replaceAt(day(9), plan);
    expect(plannedProducts(plan).toSorted()).toEqual([failing.id, second.id].toSorted());
    await expect(watched(failing)).resolves.toEqual(["orbit failing"]);
    await expect(watched(second)).resolves.toEqual(["orbit fresh"]);
    expect(mockReportError).toHaveBeenCalledExactlyOnceWith(failure, {
      extra: { phase: "engine_replace_plan", productId: failing.id },
    });

    await replaceAt(day(9, 5 * time.ONE_MINUTE), plan);
    await replaceAt(day(10, -1), answer);
    expect(plannedProducts(plan).slice(2)).toEqual([third.id]);
    await expect(watched(failing)).resolves.toEqual(["orbit failing"]);

    await replaceAt(day(10), answer);
    await expect(watched(failing)).resolves.toEqual(["orbit fresh"]);
  });

  it("reports a missing model key once and keeps every search", async () => {
    const products = [await seedReadySubscriber("first"), await seedReadySubscriber("second")];

    for (const product of products) {
      await watch(product, "orbit login");
    }

    await prisma.signalQuery.updateMany({ data: { lastRunAt: day(7) } });
    await replaceDeadSearches(day(7), sources);

    expect(mockReportMessage).toHaveBeenCalledExactlyOnceWith(expect.any(String), "warning", {
      extra: { missing: ["OPENROUTER_API_KEY"] },
    });
    expect(mockReportError).not.toHaveBeenCalled();
    await expect(Promise.all(products.map(watched))).resolves.toEqual([
      ["orbit login"],
      ["orbit login"],
    ]);
  });

  it("drops without a replacement only while the product keeps another phrase", async () => {
    const covered = await seedReadySubscriber("covered");
    const bare = await seedReadySubscriber("bare");
    await watch(covered, "orbit dead");
    await watch(covered, "orbit young", day(1));
    await watch(bare, "orbit last");
    await watchRival(bare);
    const plan = plannerOf();

    await replaceAt(day(7), plan);

    await expect(watched(covered)).resolves.toEqual(["orbit young"]);
    await expect(watched(bare)).resolves.toEqual(["orbit last"]);
    expect(mockReportMessage).toHaveBeenCalledExactlyOnceWith(expect.any(String), "warning", {
      extra: { productId: bare.id, searches: 1 },
    });

    plan.mockClear();
    await replaceAt(day(8, -1), plan);
    expect(plan).not.toHaveBeenCalled();
    await replaceAt(day(8), plan);
    expect(plannedProducts(plan)).toContain(bare.id);
  });

  it("keeps the dead ones when no new search could be stored, and needs only one that could", async () => {
    const product = await seedReadySubscriber("founder");
    await watch(product, "orbit dead");
    const plan = plannerOf("orbit first", "orbit second");
    const failure = new Error("D1 lost");
    const subscribe = vi.spyOn(repositories.productQuery, "subscribe");

    subscribe.mockRejectedValueOnce(failure).mockRejectedValueOnce(failure);
    await replaceAt(day(7), plan);
    await expect(watched(product)).resolves.toEqual(["orbit dead"]);
    expect(mockReportError).toHaveBeenCalledTimes(2);

    subscribe.mockRejectedValueOnce(failure);
    await replaceAt(day(8), plan);
    await expect(watched(product)).resolves.toEqual(["orbit second"]);
    expect(mockReportError).toHaveBeenCalledTimes(3);
    expect(mockReportError).toHaveBeenLastCalledWith(failure, {
      extra: { phase: "engine_replace_subscribe", productId: product.id },
    });
  });

  it("plans once when two ticks overlap, and keeps a search that finds a lead meanwhile", async () => {
    const product = await seedReadySubscriber("founder");
    await watch(product, "orbit dead");
    const late = await watch(product, "orbit late");
    const plan = plannerOf("orbit fresh");
    plan.mockImplementationOnce(async (...input) => {
      await findLead(product, late, day(7));
      await replaceAt(day(7, 5 * time.ONE_MINUTE), plan);
      return plannerOf("orbit fresh")(...input);
    });

    await Promise.all([replaceAt(day(7), plan), replaceAt(day(7), plan)]);

    expect(plan).toHaveBeenCalledTimes(1);
    await expect(watched(product)).resolves.toEqual(["orbit fresh", "orbit late"]);
  });

  it("gives a search at least six more days after its organization was away for a day", async () => {
    const product = await seedReadySubscriber("founder");
    const setStatus = async (status: "active" | "canceled") =>
      prisma.organizationSubscription.update({
        where: { organizationId: product.organizationId },
        data: { status },
      });
    await watch(product, "orbit login");
    const plan = plannerOf("orbit fresh");

    await setStatus("canceled");
    await replaceAt(day(8), plan);
    await restartClocks(day(8));
    await setStatus("active");
    await restartClocks(day(9));
    await replaceAt(day(15, -1), plan);
    expect(plan).not.toHaveBeenCalled();

    await replaceAt(day(15), plan);
    expect(plan).toHaveBeenCalledTimes(1);
  });
});
