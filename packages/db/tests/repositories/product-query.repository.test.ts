import type { ProductQueryOrigin } from "@huglead/storage-values";
import type { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it } from "vitest";
import { ProductQueryRepository } from "../../src/repositories/product-query.repository.js";
import {
  seedLead,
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

  it("remembers that a search is wanted again only when it was dropped before that", async () => {
    await seedQuery(d1.client, "q_2");
    await seedQuery(d1.client, "q_3");
    const dropped = { q_1: FIRST, q_2: THIRD, q_3: null };

    for (const [queryId, droppedAt] of Object.entries(dropped)) {
      const search = { productId: "p_1", queryId };
      await subscriptions().subscribe({
        ...search,
        organizationId: "t_1",
        now: FIRST,
        origin: "keyword",
      });

      if (droppedAt !== null) {
        await subscriptions().drop({ ...search, now: droppedAt });
      }
    }

    await subscriptions().wantAgain({
      addedAt: SECOND,
      productId: "p_1",
      queryIds: Object.keys(dropped),
    });

    const rows = await subscriptions().listByProductId("p_1");
    expect(
      rows.map(({ droppedAt, queryId, subscribedAt }) => [queryId, droppedAt, subscribedAt]),
    ).toEqual([
      ["q_1", FIRST, SECOND],
      ["q_2", THIRD, FIRST],
      ["q_3", null, FIRST],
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
    const statuses = ["ready", "building", "paused"] as const;

    for (const status of statuses) {
      await seedOrganization(d1.client, `t_${status}`);
      await seedProduct(d1.client, `p_${status}`, `t_${status}`, { status });
    }

    await seedQuery(d1.client, "q_2");
    const start = async (status: (typeof statuses)[number], now: Date, queryId = "q_1") =>
      subscriptions().subscribe({
        now,
        origin: "planned",
        productId: `p_${status}`,
        queryId,
        organizationId: `t_${status}`,
      });
    const started = async (status: (typeof statuses)[number]) =>
      subscriptions().hasStartedForReadyProduct({
        startedAfter: SECOND,
        organizationId: `t_${status}`,
      });

    await start("ready", SECOND);
    await start("ready", THIRD, "q_2");
    await subscriptions().drop({ productId: "p_ready", queryId: "q_2", now: THIRD });
    await start("building", THIRD);
    await start("paused", THIRD);
    await expect(started("ready")).resolves.toBe(false);

    await subscriptions().restartClocks(THIRD, LIMITS);
    await expect(started("ready")).resolves.toBe(false);

    await start("ready", THIRD, "q_2");
    await expect(started("ready")).resolves.toBe(true);
    await expect(started("building")).resolves.toBe(false);
    await expect(started("paused")).resolves.toBe(false);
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

interface Customer {
  hasLapsed?: boolean;
  status?: "building" | "paused" | "ready";
}

interface JudgedSearch {
  grade?: Partial<Prisma.SignalGradeUncheckedCreateInput>;
  query?: Partial<Prisma.SignalQueryUncheckedCreateInput>;
  subscription?: Partial<Prisma.ProductQueryUncheckedCreateInput>;
}

type CustomerSearch = Customer & JudgedSearch;

async function seedCustomer(
  productId: string,
  { hasLapsed = false, status = "ready" }: Customer = {},
): Promise<void> {
  const organizationId = `t_${productId}`;
  await seedOrganization(d1.client, organizationId);
  await seedSubscription(d1.client, organizationId, { status: hasLapsed ? "canceled" : "active" });
  await seedProduct(d1.client, productId, organizationId, { status });
}

async function seedJudged(
  id: string,
  productId: string,
  { grade, query, subscription }: JudgedSearch,
): Promise<void> {
  const owner = { productId, queryId: id, organizationId: `t_${productId}` };
  await seedQuery(d1.client, id, query);
  await d1.client.productQuery.create({
    data: { ...owner, subscribedAt: daysAgo(7), ...subscription },
  });

  if (grade !== undefined) {
    await seedSignal(d1.client, id);
    await d1.client.signalGrade.create({ data: { ...owner, signalId: id, ...grade } });
  }
}

async function seedCustomerSearch(id: string, search: CustomerSearch = {}): Promise<void> {
  await seedCustomer(id, search);
  await seedJudged(id, id, search);
}

describe("dead searches on D1", () => {
  beforeEach(async () => {
    await seedQuery(d1.client, "reddit_ran", { lastRunAt: daysAgo(3) });
    await seedQuery(d1.client, "x_silent", { source: "x", lastRunAt: daysAgo(3, -1) });
  });

  it("are those with a fair week behind them, and an unfair one starts the clock again", async () => {
    const dead: Record<string, CustomerSearch> = {
      no_lead: {},
      old_lead: { subscription: { subscribedAt: daysAgo(30), lastLeadAt: daysAgo(7) } },
      fresh_grade: { grade: { createdAt: daysAgo(1, 1) } },
      forgotten_grade: { grade: { createdAt: daysAgo(7, -1) } },
      graded: { grade: { createdAt: daysAgo(2), gradedAt: daysAgo(1) } },
      grade_of_other_search: { grade: { createdAt: daysAgo(2), queryId: "reddit_ran" } },
    };
    const alive: Record<string, CustomerSearch> = {
      new: { subscription: { subscribedAt: daysAgo(7, 1) } },
      new_lead: { subscription: { lastLeadAt: daysAgo(7, 1) } },
      dropped: { subscription: { droppedAt: daysAgo(1) }, status: "paused" },
      rival: { query: { ...RIVAL_PAGE, lastRunAt: daysAgo(1) } },
    };
    const unfair: Record<string, CustomerSearch> = {
      silent_source: { query: { source: "x" } },
      source_that_never_ran: { query: { source: "web" } },
      paused: { status: "paused" },
      building: { status: "building" },
      lapsed: { hasLapsed: true },
      late_grade: { grade: { createdAt: daysAgo(1) } },
      week_old_grade: { grade: { createdAt: daysAgo(7) } },
    };

    for (const [id, search] of Object.entries({ ...dead, ...alive, ...unfair })) {
      await seedCustomerSearch(id, search);
    }

    const found = await subscriptions().listProductIdsWithDead({ limit: 50, limits: LIMITS });
    expect(found.toSorted()).toEqual(Object.keys(dead).toSorted());

    await subscriptions().restartClocks(NOW, LIMITS);
    const restarted = await d1.client.productQuery.findMany({ where: { lastLeadAt: NOW } });
    expect(restarted.map(({ productId }) => productId).toSorted()).toEqual(
      Object.keys(unfair).toSorted(),
    );
  });

  it("are never those for a competitor's new followers", async () => {
    const lastRunAt = daysAgo(1);
    await seedCustomerSearch("phrase", { query: { lastRunAt, source: "x" } });
    await seedCustomerSearch("rival_followers", { query: { ...RIVAL_FOLLOWERS, lastRunAt } });

    await expect(
      subscriptions().listProductIdsWithDead({ limit: 50, limits: LIMITS }),
    ).resolves.toEqual(["phrase"]);
    await expect(
      subscriptions().claimDead({ ...CLAIM, productId: "rival_followers" }),
    ).resolves.toEqual([]);
  });

  it("are listed longest-dead first and claimed once, for a day", async () => {
    await seedCustomerSearch("p_8_days", { subscription: { subscribedAt: daysAgo(8) } });
    await seedCustomerSearch("p_9_days", {
      subscription: { subscribedAt: daysAgo(40), lastLeadAt: daysAgo(9) },
    });
    await seedCustomerSearch("p_7_days");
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
    await seedCustomer("p_claimed");

    for (const queryId of [...claimed, "q_other"]) {
      await seedQuery(d1.client, queryId);
      await d1.client.productQuery.create({
        data: {
          productId: "p_claimed",
          queryId,
          organizationId: "t_p_claimed",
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

describe("searches with only rejected leads on D1", () => {
  const REJECTED = { status: "rejected", statusChangedAt: daysAgo(1) } as const;
  const LIMIT = { limit: 50, minRejected: 2 };

  interface FoundLead extends Partial<Prisma.LeadUncheckedCreateInput> {
    wasWrittenTo?: true;
  }

  async function seedFound(
    id: string,
    leads: readonly FoundLead[],
    { grade, ...search }: CustomerSearch = {},
  ): Promise<void> {
    await seedCustomerSearch(id, {
      ...search,
      subscription: { leadCount: leads.length, ...search.subscription },
    });

    for (const [index, { wasWrittenTo, ...lead }] of leads.entries()) {
      const owner = { productId: id, organizationId: `t_${id}` };
      const { id: signalId } = await seedSignal(d1.client, `${id}_${String(index)}`);
      await d1.client.signalGrade.create({ data: { ...owner, queryId: id, signalId, ...grade } });
      await seedLead(d1.client, signalId, owner, { topSignalId: signalId, ...lead });
      await d1.client.leadEvent.create({
        data: {
          organizationId: owner.organizationId,
          leadId: signalId,
          type: wasWrittenTo ? "contacted" : "ready",
        },
      });
    }
  }

  it("are those with enough of them since they were added, and none that was written to", async () => {
    const rejected: Record<string, [FoundLead[], CustomerSearch?]> = {
      enough: [[REJECTED, REJECTED]],
      enough_and_undecided: [[REJECTED, REJECTED, { status: "ready" }]],
      enough_and_hidden: [[REJECTED, REJECTED, { status: "hidden" }]],
      at_the_moment_it_was_added: [
        [REJECTED, REJECTED],
        { subscription: { subscribedAt: daysAgo(1) } },
      ],
    };
    const others: Record<string, [FoundLead[], CustomerSearch?]> = {
      too_few: [[REJECTED, { status: "new" }]],
      too_few_and_hidden: [[REJECTED, { status: "hidden" }, { status: "hidden" }]],
      one_written_to: [[REJECTED, REJECTED, { status: "contacted" }]],
      one_rejected_after_writing: [[REJECTED, REJECTED, { ...REJECTED, wasWrittenTo: true }]],
      one_rejected_when_writing: [[REJECTED, REJECTED, { ...REJECTED, sentChannel: "email" }]],
      added_again: [[REJECTED, REJECTED], { subscription: { subscribedAt: daysAgo(1, 1) } }],
      dropped: [[REJECTED, REJECTED], { subscription: { droppedAt: NOW } }],
      lapsed: [[REJECTED, REJECTED], { hasLapsed: true }],
      paused: [[REJECTED, REJECTED], { status: "paused" }],
      rival: [[REJECTED, REJECTED], { query: RIVAL_PAGE }],
      of_another_search: [[REJECTED, REJECTED], { grade: { queryId: "q_1" } }],
    };

    for (const [id, [leads, search]] of Object.entries({ ...rejected, ...others })) {
      await seedFound(id, leads, search);
    }

    const found = await subscriptions().listProductIdsWithRejected(LIMIT);
    expect(found.toSorted()).toEqual(Object.keys(rejected).toSorted());
    await expect(
      subscriptions().listProductIdsWithRejected({ ...LIMIT, limit: 2 }),
    ).resolves.toHaveLength(2);
    await expect(
      subscriptions().listRejectedIds({ minRejected: 2, productId: "enough" }),
    ).resolves.toEqual(["enough"]);
    await expect(
      subscriptions().listRejectedIds({ minRejected: 2, productId: "too_few" }),
    ).resolves.toEqual([]);
  });

  it("stay so when the clock starts again after a pause", async () => {
    await seedFound("p_paused", [REJECTED, REJECTED], { status: "paused" });

    await subscriptions().restartClocks(NOW, LIMITS);
    await d1.client.product.update({ where: { id: "p_paused" }, data: { status: "ready" } });

    await expect(
      subscriptions().listRejectedIds({ minRejected: 2, productId: "p_paused" }),
    ).resolves.toEqual(["p_paused"]);
  });

  it("are dropped only while that is still true, also when it was true before", async () => {
    await seedFound("p_found", [REJECTED, REJECTED]);
    const search = { minRejected: 2, productId: "p_found" };
    const drop = async () =>
      subscriptions().dropRejected({ ...search, now: NOW, queryIds: ["p_found"] });
    const droppedAt = async () =>
      (await subscriptions().listByProductId("p_found")).map((row) => row.droppedAt);
    const change = async (data: Prisma.LeadUncheckedUpdateInput) =>
      d1.client.lead.update({ where: { id: "p_found_0" }, data });
    const isOnlyRejected = async () =>
      subscriptions().hasOnlyRejected({ ...search, queryId: "p_found" });

    await change({ status: "new" });
    await drop();
    await expect(droppedAt()).resolves.toEqual([null]);
    await expect(isOnlyRejected()).resolves.toBe(false);

    await change({ status: "rejected" });
    await drop();
    await expect(droppedAt()).resolves.toEqual([NOW]);
    await expect(isOnlyRejected()).resolves.toBe(true);
  });

  it("are counted per search, for one organization", async () => {
    await seedFound("p_one", [REJECTED, REJECTED, { ...REJECTED, wasWrittenTo: true }]);
    await seedFound("p_two", [REJECTED, { status: "hidden" }]);
    await seedFound("p_none", [{ status: "contacted" }]);
    const countOf = async (id: string) =>
      subscriptions().countRejected({ id, organizationId: `t_${id}` });

    await expect(countOf("p_one")).resolves.toEqual(new Map([["p_one", 2]]));
    await expect(countOf("p_two")).resolves.toEqual(new Map([["p_two", 1]]));
    await expect(countOf("p_none")).resolves.toEqual(new Map());
    await expect(
      subscriptions().countRejected({ id: "p_one", organizationId: "t_p_two" }),
    ).resolves.toEqual(new Map());
  });
});

describe("searches with hidden leads on D1", () => {
  const OWNER = { productId: "p_found", organizationId: "t_p_found" };

  interface LinkedPost {
    gradedAt: Date;
    postedAt?: Date;
    queryId: string | null;
  }

  async function seedLinked(
    id: string,
    posts: readonly LinkedPost[],
    createdAt = SECOND,
  ): Promise<void> {
    await seedLead(d1.client, id, OWNER, { createdAt, status: "hidden", topSignalId: null });

    for (const [index, { gradedAt, postedAt = FIRST, queryId }] of posts.entries()) {
      const { id: signalId } = await seedSignal(d1.client, `${id}_${String(index)}`, { postedAt });
      await d1.client.signalGrade.create({
        data: { ...OWNER, gradedAt, leadId: id, queryId, signalId },
      });
      await d1.client.lead.update({ where: { id }, data: { topSignalId: signalId } });
    }
  }

  async function shownCounts() {
    const [searches, buyerSearches] = await Promise.all([
      subscriptions().listByProductId(OWNER.productId),
      subscriptions().listBuyerSearches(OWNER.organizationId),
    ]);
    const countsOf = (rows: readonly { leadCount: number; queryId: string }[]) =>
      Object.fromEntries(rows.map(({ leadCount, queryId }) => [queryId, leadCount]));

    expect(countsOf(buyerSearches)).toEqual(countsOf(searches));
    return countsOf(searches);
  }

  beforeEach(async () => {
    await seedCustomer(OWNER.productId);
  });

  it("do not count them, on the search whose post made each lead", async () => {
    await seedJudged("q_first", OWNER.productId, { subscription: { leadCount: 3 } });
    await seedJudged("q_later", OWNER.productId, { subscription: { leadCount: 1 } });
    await seedLinked("by_grade", [
      { gradedAt: SECOND, queryId: "q_first" },
      { gradedAt: THIRD, queryId: "q_later" },
    ]);
    await seedLinked("by_post", [
      { gradedAt: SECOND, postedAt: FIRST, queryId: "q_first" },
      { gradedAt: SECOND, postedAt: SECOND, queryId: "q_later" },
    ]);
    await seedLinked("without_search", [
      { gradedAt: SECOND, queryId: null },
      { gradedAt: THIRD, queryId: "q_later" },
    ]);
    await seedLinked("not_linked_yet", []);

    await expect(shownCounts()).resolves.toEqual({ q_first: 1, q_later: 1 });
  });

  it("do not count them on the search of an older post that was linked afterwards", async () => {
    await seedJudged("q_older", OWNER.productId, { subscription: { leadCount: 1 } });
    await seedJudged("q_creating", OWNER.productId, { subscription: { leadCount: 1 } });
    await seedLinked(
      "l_relinked",
      [
        { gradedAt: FIRST, queryId: "q_older" },
        { gradedAt: SECOND, queryId: "q_creating" },
      ],
      new Date(SECOND.getTime() + 1000),
    );

    await expect(shownCounts()).resolves.toEqual({ q_creating: 0, q_older: 1 });
  });

  it("may be dropped as searches without leads until one is shown again", async () => {
    await seedJudged("q_hidden", OWNER.productId, { subscription: { leadCount: 1 } });
    await seedLinked("l_hidden", [{ gradedAt: SECOND, queryId: "q_hidden" }]);
    const search = { productId: OWNER.productId, queryId: "q_hidden", now: NOW };
    const setStatus = async (status: "hidden" | "new") =>
      d1.client.lead.update({ where: { id: "l_hidden" }, data: { status } });

    await expect(shownCounts()).resolves.toEqual({ q_hidden: 0 });

    await setStatus("new");
    await expect(shownCounts()).resolves.toEqual({ q_hidden: 1 });
    await expect(subscriptions().drop({ ...search, leadCount: 0 })).resolves.toBe(false);

    await setStatus("hidden");
    await expect(subscriptions().drop({ ...search, leadCount: 0 })).resolves.toBe(true);
    await expect(subscriptions().drop({ ...search, leadCount: 0 })).resolves.toBe(false);
  });

  it("never count fewer than none", async () => {
    await seedJudged("q_uncounted", OWNER.productId, {});
    await seedLinked("l_uncounted", [{ gradedAt: SECOND, queryId: "q_uncounted" }]);

    await expect(shownCounts()).resolves.toEqual({ q_uncounted: 0 });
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
    };
    await seedCustomer("p_ready");

    for (const [id, search] of Object.entries({ ...listed, ...others })) {
      await seedJudged(id, "p_ready", search);
    }

    await seedCustomerSearch("other", { ...listed.graded });
    await seedCustomerSearch("paused", { status: "paused", query: ran });
    await seedCustomerSearch("building", { status: "building", query: ran });
    await seedCustomerSearch("lapsed", { hasLapsed: true, query: ran });
    const list = async (productId: string) => subscriptions().listBuyerSearches(`t_${productId}`);
    const found = await list("p_ready");

    expect(Object.fromEntries(found.map(({ progress, queryId }) => [queryId, progress]))).toEqual({
      no_posts: "finished",
      graded: "finished",
      grade_of_other_search: "finished",
      never_ran: "not_run",
      never_ran_with_stored_post: "not_run",
      not_fully_graded: "grading",
    });
    await expect(list("other")).resolves.toEqual([
      { ...subscription, progress: "finished", queryId: "other", source: "x" },
    ]);

    for (const productId of ["paused", "building", "lapsed"]) {
      await expect(list(productId)).resolves.toEqual([]);
    }
  });
});
