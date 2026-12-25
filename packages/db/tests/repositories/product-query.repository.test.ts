import type { ProductQueryOrigin } from "@huglead/storage-values";
import type { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it } from "vitest";
import { ProductQueryRepository } from "../../src/repositories/product-query.repository.js";
import {
  seedOrganization,
  seedProduct,
  seedQuery,
  seedSignal,
  seedSubscription,
} from "../helpers/d1-fixtures.js";
import { useScratchPrisma } from "../helpers/scratch-d1.js";

const d1 = useScratchPrisma();

const FIRST = new Date("2026-06-01T00:00:00.000Z");
const SECOND = new Date("2026-06-02T00:00:00.000Z");
const THIRD = new Date("2026-06-03T00:00:00.000Z");
const PAIR = { productId: "p_1", queryId: "q_1" };

function subscriptions(): ProductQueryRepository {
  return new ProductQueryRepository(d1.client);
}

beforeEach(async () => {
  await seedOrganization(d1.client, "t_1");
  await seedProduct(d1.client, "p_1", "t_1");
  await seedQuery(d1.client, "q_1");
});

describe("ProductQueryRepository on D1", () => {
  it("subscribes once, drops once and revives a dropped subscription", async () => {
    const subscribe = async (now: Date, origin: ProductQueryOrigin) =>
      subscriptions().subscribe({ ...PAIR, organizationId: "t_1", now, origin });
    await expect(subscribe(FIRST, "competitor")).resolves.toBe(true);
    await expect(subscribe(SECOND, "keyword")).resolves.toBe(false);

    const [live, ...others] = await subscriptions().listByProductId("p_1");
    expect(others).toEqual([]);
    expect(live).toMatchObject({
      ...PAIR,
      origin: "competitor",
      droppedAt: null,
      subscribedAt: FIRST,
      query: { id: "q_1", spec: { type: "phrase", phrase: "q_1" } },
    });

    await expect(subscriptions().drop({ ...PAIR, now: SECOND })).resolves.toBe(true);
    await expect(subscriptions().drop({ ...PAIR, now: THIRD })).resolves.toBe(false);
    await expect(subscriptions().listByProductId("p_1")).resolves.toMatchObject([
      { droppedAt: SECOND },
    ]);

    await expect(subscribe(THIRD, "keyword")).resolves.toBe(true);
    await expect(subscriptions().listByProductId("p_1")).resolves.toMatchObject([
      { id: live?.id, origin: "keyword", droppedAt: null, subscribedAt: THIRD },
    ]);
  });

  it("drops a search only while it has the number of leads asked for", async () => {
    await subscriptions().subscribe({
      ...PAIR,
      organizationId: "t_1",
      now: FIRST,
      origin: "planned",
    });
    await subscriptions().recordGrades({ ...PAIR, graded: 0, leads: 1, now: SECOND });

    await expect(subscriptions().drop({ ...PAIR, leadCount: 0, now: THIRD })).resolves.toBe(false);
    await expect(subscriptions().drop({ ...PAIR, leadCount: 1, now: THIRD })).resolves.toBe(true);
  });

  it("adds up grades and moves the last lead only when there was one", async () => {
    await subscriptions().subscribe({
      ...PAIR,
      organizationId: "t_1",
      now: FIRST,
      origin: "planned",
    });

    await subscriptions().recordGrades({ ...PAIR, graded: 5, leads: 2, now: SECOND });
    await subscriptions().recordGrades({ ...PAIR, graded: 3, leads: 0, now: THIRD });

    await expect(subscriptions().listByProductId("p_1")).resolves.toMatchObject([
      { gradedCount: 8, leadCount: 2, lastLeadAt: SECOND },
    ]);
  });

  it("knows whether a live search of a ready product started after a moment", async () => {
    await seedOrganization(d1.client, "t_2");
    await seedProduct(d1.client, "p_ready", "t_1", { status: "ready" });
    await seedProduct(d1.client, "p_building", "t_1", { status: "building" });
    await seedProduct(d1.client, "p_paused", "t_1", { status: "paused" });
    await seedProduct(d1.client, "p_other_organization", "t_2", { status: "ready" });
    await seedQuery(d1.client, "q_2");
    const start = async (productId: string, now: Date, queryId = "q_1", organizationId = "t_1") =>
      subscriptions().subscribe({ now, origin: "planned", productId, queryId, organizationId });
    const started = async (productId?: string) =>
      subscriptions().hasStartedForReadyProduct({
        productId,
        startedAfter: SECOND,
        organizationId: "t_1",
      });

    await start("p_ready", SECOND);
    await start("p_ready", THIRD, "q_2");
    await subscriptions().drop({ productId: "p_ready", queryId: "q_2", now: THIRD });
    await start("p_building", THIRD);
    await start("p_paused", THIRD);
    await start("p_other_organization", THIRD, "q_1", "t_2");
    await expect(started()).resolves.toBe(false);

    await subscriptions().restartClocks(THIRD, LIMITS);
    await expect(started()).resolves.toBe(false);

    await start("p_ready", THIRD, "q_2");
    await expect(started()).resolves.toBe(true);
    await expect(started("p_ready")).resolves.toBe(true);
    await expect(started("p_building")).resolves.toBe(false);
  });
});

const DAY_MS = 86_400_000;
const NOW = new Date("2026-06-20T07:00:00.000Z");

function daysAgo(days: number, laterMs = 0): Date {
  return new Date(NOW.getTime() - days * DAY_MS + laterMs);
}

const LIMITS = {
  gradeOverdueBefore: daysAgo(1),
  noLeadSince: daysAgo(7),
  sourceRanSince: daysAgo(3),
};
const RIVAL_PAGE = {
  source: "linkedin",
  spec: { type: "competitor", domain: "rival.example", linkedinUrl: "https://a.example" },
} as const;
const RIVAL_FOLLOWERS = {
  source: "x",
  spec: { type: "followers", domain: "rival.example", xHandle: "rival" },
} as const;
const CLAIM = { claimedAt: daysAgo(6), limits: LIMITS, now: NOW };

interface JudgedSearch {
  grade?: Partial<Prisma.SignalGradeUncheckedCreateInput>;
  product?: Partial<Prisma.ProductUncheckedCreateInput>;
  query?: Partial<Prisma.SignalQueryUncheckedCreateInput>;
  subscription?: Partial<Prisma.ProductQueryUncheckedCreateInput>;
  organizationId?: string;
}

async function seedJudged(
  id: string,
  { grade, product, query, subscription, organizationId = "t_paying" }: JudgedSearch = {},
): Promise<void> {
  await seedProduct(d1.client, id, organizationId, { status: "ready", ...product });
  await seedQuery(d1.client, id, query);
  await d1.client.productQuery.create({
    data: { productId: id, queryId: id, organizationId, subscribedAt: daysAgo(7), ...subscription },
  });

  if (grade !== undefined) {
    await seedSignal(d1.client, id);
    await d1.client.signalGrade.create({
      data: { productId: id, queryId: id, signalId: id, organizationId, ...grade },
    });
  }
}

describe("dead searches on D1", () => {
  beforeEach(async () => {
    await seedOrganization(d1.client, "t_paying");
    await seedSubscription(d1.client, "t_paying");
    await seedOrganization(d1.client, "t_lapsed");
    await seedSubscription(d1.client, "t_lapsed", { status: "canceled" });
    await seedQuery(d1.client, "reddit_ran", { lastRunAt: daysAgo(3) });
    await seedQuery(d1.client, "x_silent", { source: "x", lastRunAt: daysAgo(3, -1) });
  });

  it("are those with a fair week behind them, and an unfair one starts the clock again", async () => {
    const dead: Record<string, JudgedSearch> = {
      no_lead: {},
      old_lead: { subscription: { subscribedAt: daysAgo(30), lastLeadAt: daysAgo(7) } },
      fresh_grade: { grade: { createdAt: daysAgo(1, 1) } },
      forgotten_grade: { grade: { createdAt: daysAgo(7, -1) } },
      graded: { grade: { createdAt: daysAgo(2), gradedAt: daysAgo(1) } },
      grade_of_other_search: { grade: { createdAt: daysAgo(2), queryId: "reddit_ran" } },
    };
    const alive: Record<string, JudgedSearch> = {
      new: { subscription: { subscribedAt: daysAgo(7, 1) } },
      new_lead: { subscription: { lastLeadAt: daysAgo(7, 1) } },
      dropped: { subscription: { droppedAt: daysAgo(1) }, product: { status: "paused" } },
      rival: { query: { ...RIVAL_PAGE, lastRunAt: daysAgo(1) } },
    };
    const unfair: Record<string, JudgedSearch> = {
      silent_source: { query: { source: "x" } },
      source_that_never_ran: { query: { source: "web" } },
      paused: { product: { status: "paused" } },
      building: { product: { status: "building" } },
      lapsed: { organizationId: "t_lapsed" },
      late_grade: { grade: { createdAt: daysAgo(1) } },
      week_old_grade: { grade: { createdAt: daysAgo(7) } },
    };

    for (const [id, search] of Object.entries({ ...dead, ...alive, ...unfair })) {
      await seedJudged(id, search);
    }

    const found = await subscriptions().listProductIdsWithDead({ limit: 50, limits: LIMITS });
    expect(found.toSorted()).toEqual(Object.keys(dead).toSorted());

    await subscriptions().restartClocks(NOW, LIMITS);
    const restarted = await d1.client.productQuery.findMany({ where: { subscribedAt: NOW } });
    expect(restarted.map(({ productId }) => productId).toSorted()).toEqual(
      Object.keys(unfair).toSorted(),
    );
  });

  it("are never those for a competitor's new followers", async () => {
    const lastRunAt = daysAgo(1);
    await seedJudged("phrase", { query: { lastRunAt, source: "x" } });
    await seedJudged("rival_followers", { query: { ...RIVAL_FOLLOWERS, lastRunAt } });

    await expect(
      subscriptions().listProductIdsWithDead({ limit: 50, limits: LIMITS }),
    ).resolves.toEqual(["phrase"]);
    await expect(
      subscriptions().claimDead({ ...CLAIM, productId: "rival_followers" }),
    ).resolves.toEqual([]);
  });

  it("are listed longest-dead first and claimed once, for a day", async () => {
    await seedJudged("p_8_days", { subscription: { subscribedAt: daysAgo(8) } });
    await seedJudged("p_9_days", {
      subscription: { subscribedAt: daysAgo(40), lastLeadAt: daysAgo(9) },
    });
    await seedJudged("p_7_days");
    const list = async (limit: number, limits = LIMITS) =>
      subscriptions().listProductIdsWithDead({ limit, limits });

    await expect(list(2)).resolves.toEqual(["p_9_days", "p_8_days"]);

    const claims = await Promise.all([
      subscriptions().claimDead({ ...CLAIM, productId: "p_9_days" }),
      subscriptions().claimDead({ ...CLAIM, productId: "p_9_days" }),
    ]);
    expect(claims.flat()).toEqual(["p_9_days"]);
    await expect(list(2)).resolves.toEqual(["p_8_days", "p_7_days"]);
    await expect(list(3, { ...LIMITS, noLeadSince: daysAgo(6) })).resolves.toHaveLength(3);
  });

  it("are dropped only while nothing happened to them since the claim", async () => {
    const claimed = ["q_dead", "q_found_lead", "q_added_again", "q_dropped"];
    await seedProduct(d1.client, "p_claimed", "t_paying", { status: "ready" });

    for (const queryId of [...claimed, "q_other"]) {
      await seedQuery(d1.client, queryId);
      await d1.client.productQuery.create({
        data: {
          productId: "p_claimed",
          queryId,
          organizationId: "t_paying",
          subscribedAt: daysAgo(6),
        },
      });
    }

    const change = async (queryId: string, data: Prisma.ProductQueryUncheckedUpdateManyInput) =>
      d1.client.productQuery.updateMany({ where: { queryId }, data });
    await change("q_dead", { lastLeadAt: daysAgo(8) });
    await change("q_found_lead", { lastLeadAt: NOW });
    await change("q_added_again", { subscribedAt: NOW });
    await change("q_dropped", { droppedAt: daysAgo(1) });

    await subscriptions().dropClaimed({
      claimedAt: CLAIM.claimedAt,
      now: NOW,
      productId: "p_claimed",
      queryIds: claimed,
    });

    const dropped = await d1.client.productQuery.findMany({ where: { droppedAt: NOW } });
    expect(dropped.map(({ queryId }) => queryId)).toEqual(["q_dead"]);
  });
});

describe("searches for buyers on D1", () => {
  it("are the live phrase searches of ready products, with how far each one is", async () => {
    const ran = { lastRunAt: NOW };
    const subscription = { gradedCount: 5, leadCount: 1 };
    const listed: Record<string, JudgedSearch> = {
      no_posts: { query: ran },
      graded: { grade: { gradedAt: NOW }, query: { ...ran, source: "x" }, subscription },
      grade_of_other_search: { grade: { queryId: "q_1" }, query: { ...ran, source: "linkedin" } },
      never_ran: {},
      never_ran_with_stored_post: { grade: { gradedAt: null } },
      not_fully_graded: { grade: { gradedAt: null }, query: ran },
    };
    const others: Record<string, JudgedSearch> = {
      on_the_web: { query: { ...ran, source: "web" } },
      rival: { query: { ...ran, ...RIVAL_PAGE } },
      rival_followers: { query: { ...ran, ...RIVAL_FOLLOWERS } },
      dropped: { query: ran, subscription: { droppedAt: NOW } },
      paused: { product: { status: "paused" }, query: ran },
      building: { product: { status: "building" }, query: ran },
      lapsed: { query: ran, organizationId: "t_lapsed" },
      of_other_organization: { query: ran, organizationId: "t_other" },
    };
    await seedOrganization(d1.client, "t_paying");
    await seedSubscription(d1.client, "t_paying");
    await seedOrganization(d1.client, "t_other");
    await seedSubscription(d1.client, "t_other");
    await seedOrganization(d1.client, "t_lapsed");
    await seedSubscription(d1.client, "t_lapsed", { status: "canceled" });

    for (const [id, search] of Object.entries({ ...listed, ...others })) {
      await seedJudged(id, search);
    }

    const list = async (organizationId: string, productId?: string) =>
      subscriptions().listBuyerSearches({ productId, organizationId });
    const found = await list("t_paying");

    expect(Object.fromEntries(found.map(({ progress, queryId }) => [queryId, progress]))).toEqual({
      no_posts: "finished",
      graded: "finished",
      grade_of_other_search: "finished",
      never_ran: "not_run",
      never_ran_with_stored_post: "not_run",
      not_fully_graded: "grading",
    });
    await expect(list("t_paying", "graded")).resolves.toEqual([
      { ...subscription, progress: "finished", queryId: "graded", source: "x" },
    ]);
    await expect(list("t_lapsed")).resolves.toEqual([]);
  });
});
