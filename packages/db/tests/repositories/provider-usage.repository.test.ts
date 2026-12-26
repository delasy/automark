import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  type CostReservation,
  ProviderUsageRepository,
} from "../../src/repositories/provider-usage.repository.js";
import {
  seedOrganization,
  seedProduct,
  seedQuery,
  seedSubscription,
} from "../helpers/d1-fixtures.js";
import { useScratchPrisma } from "../helpers/scratch-d1.js";

const d1 = useScratchPrisma();

describe("ProviderUsageRepository on D1", () => {
  it("stores one row per paid call", async () => {
    await seedQuery(d1.client, "q_1");
    const usage = {
      provider: "context_dev",
      operation: "search",
      units: 3,
      costMicros: 6000,
      queryId: "q_1",
    } as const;
    const repository = new ProviderUsageRepository(d1.client);

    await repository.create(usage);
    await repository.create(usage);

    await expect(d1.client.providerUsage.findMany()).resolves.toMatchObject([
      { ...usage, productId: null },
      { ...usage, productId: null },
    ]);
  });

  it("keeps the cost of a call whose product is deleted, before or after it is stored", async () => {
    await seedOrganization(d1.client, "t_1");
    await seedProduct(d1.client, "p_1", "t_1");
    await seedOrganization(d1.client, "t_2");
    await seedProduct(d1.client, "p_2", "t_2");
    const repository = new ProviderUsageRepository(d1.client);
    const spend = async (productId: string, costMicros: number) =>
      repository.create({
        provider: "openrouter",
        operation: "profile.write",
        units: 900,
        costMicros,
        productId,
      });

    await spend("p_1", 1);
    await spend("p_2", 2);
    await d1.client.product.delete({ where: { id: "p_1" } });
    await spend("p_1", 3);

    await expect(
      d1.client.providerUsage.findMany({ orderBy: { costMicros: "asc" } }),
    ).resolves.toMatchObject([
      { costMicros: 1, productId: null },
      { costMicros: 2, productId: "p_2" },
      { costMicros: 3, productId: null },
    ]);
  });

  it("adds up the cost since a moment, that moment included, beyond 32 bits", async () => {
    const midnight = new Date("2026-06-02T00:00:00.000Z");
    const repository = new ProviderUsageRepository(d1.client);
    const spend = async (createdAt: string, costMicros: number) =>
      repository.create({
        provider: "apify",
        operation: "posts",
        units: 1,
        costMicros,
        createdAt: new Date(createdAt),
      });
    await expect(repository.costMicrosSince(midnight)).resolves.toBe(0);

    await spend("2026-06-01T23:59:59.999Z", 7);
    await spend("2026-06-02T00:00:00.000Z", 2_000_000_000);
    await spend("2026-06-02T18:30:00.000Z", 2_000_000_001);

    await expect(repository.costMicrosSince(midnight)).resolves.toBe(4_000_000_001);
  });

  it("reserves a cost only below what one organization may spend on one operation", async () => {
    const midnight = new Date("2026-06-02T00:00:00.000Z");
    const now = new Date("2026-06-20T00:00:00.000Z");
    await seedOrganization(d1.client, "t_1");
    await seedOrganization(d1.client, "t_2");
    await seedProduct(d1.client, "p_1", "t_1");
    await seedProduct(d1.client, "p_2", "t_2");
    const repository = new ProviderUsageRepository(d1.client);
    const spend = async (productId: string, data: object = {}) =>
      repository.create({
        provider: "treg",
        operation: "people",
        units: 1,
        costMicros: 100,
        productId,
        createdAt: midnight,
        ...data,
      });
    const reserve = async (id: string, maxCostMicros: number, productId = "p_1") =>
      repository.reserveOrganizationCost({
        capMicros: 10,
        id,
        maxCostMicros,
        now,
        operation: "people",
        productId,
        provider: "treg",
        since: midnight,
      });
    await spend("p_1", { costMicros: 1 });
    await spend("p_1", { costMicros: 2 });
    await spend("p_2");
    await spend("p_1", { operation: "jobs" });
    await spend("p_1", { createdAt: new Date(midnight.getTime() - 1) });

    await expect(reserve("r_1", 8)).resolves.toBe(false);
    await expect(reserve("r_1", 7)).resolves.toBe(true);
    await expect(reserve("r_2", 1)).resolves.toBe(false);
    await expect(reserve("r_1", 7)).resolves.toBe(true);
    await expect(reserve("r_3", 1, "no-such-product")).resolves.toBe(false);

    await repository.settleCost("r_1", { costMicros: 6, units: 1 });
    await expect(reserve("r_2", 1)).resolves.toBe(true);
    await expect(repository.findById("r_3")).resolves.toBeNull();
    await expect(repository.findById("r_1")).resolves.toMatchObject({ costMicros: 6 });
    await expect(
      d1.client.providerUsage.findMany({
        where: { id: { startsWith: "r_" } },
        orderBy: { id: "asc" },
      }),
    ).resolves.toMatchObject([
      { id: "r_1", costMicros: 6, units: 1, productId: "p_1", createdAt: now },
      { id: "r_2", costMicros: 1, units: 0, productId: "p_1", createdAt: now },
    ]);
  });

  it("lets only as many reservations through at the same moment as fit", async () => {
    await seedOrganization(d1.client, "t_1");
    await seedProduct(d1.client, "p_1", "t_1");
    const repository = new ProviderUsageRepository(d1.client);
    const now = new Date("2026-06-20T00:00:00.000Z");

    const reserved = await Promise.all(
      ["r_1", "r_2", "r_3", "r_4"].map(async (id) =>
        repository.reserveOrganizationCost({
          capMicros: 10,
          id,
          maxCostMicros: 4,
          now,
          operation: "people",
          productId: "p_1",
          provider: "treg",
          since: new Date("2026-06-02T00:00:00.000Z"),
        }),
      ),
    );

    expect(reserved.filter(Boolean)).toHaveLength(2);
  });
});

const PROPERTY_TIMEOUT_MS = 60_000;
const NOW = new Date("2026-06-02T12:00:00.000Z");
const EARLIER = new Date(NOW.getTime() - 60_000);
const LATER = new Date(NOW.getTime() + 60_000);

function usage(): ProviderUsageRepository {
  return new ProviderUsageRepository(d1.client);
}

function costOf(productId: string, data: Partial<CostReservation> = {}): CostReservation {
  return {
    day: { capMicros: 1000, since: EARLIER },
    kind: "preview",
    maxCostMicros: 10,
    now: NOW,
    operation: "reddit_search",
    productId,
    provider: "context_dev",
    run: { capMicros: 100, since: EARLIER },
    ...data,
  };
}

async function seedPreview(id: string): Promise<void> {
  await seedOrganization(d1.client, id);
  await seedProduct(d1.client, id, id, { previewEndsAt: LATER });
}

describe("ProviderUsageRepository.reserveCost on D1", () => {
  it("stores the highest cost first and replaces it with the real one", async () => {
    await seedPreview("t_1");
    await seedQuery(d1.client, "q_1");

    const id = await usage().reserveCost(costOf("t_1", { queryId: "q_1" }));
    const run = { kind: "preview", productId: "t_1", since: EARLIER } as const;

    await expect(d1.client.providerUsage.findMany()).resolves.toEqual([
      {
        id,
        provider: "context_dev",
        operation: "preview:reddit_search",
        units: 0,
        costMicros: 10,
        queryId: "q_1",
        productId: "t_1",
        createdAt: NOW,
      },
    ]);
    await expect(usage().costOfUnpaidRun(run)).resolves.toEqual({
      reservedMicros: 10,
      settledMicros: 0,
    });

    await usage().settleCost(id ?? "", { costMicros: 4, units: 2 });

    await expect(usage().costOfUnpaidRun(run)).resolves.toEqual({
      reservedMicros: 0,
      settledMicros: 4,
    });
  });

  it("is refused outside an open preview, for a lapsed, deleted or unknown owner", async () => {
    await seedOrganization(d1.client, "t_none");
    await seedProduct(d1.client, "t_none", "t_none");
    await seedOrganization(d1.client, "t_ended");
    await seedProduct(d1.client, "t_ended", "t_ended", { previewEndsAt: NOW });
    await seedPreview("t_lapsed");
    await seedSubscription(d1.client, "t_lapsed", { status: "canceled" });
    await seedPreview("t_deleted");
    await d1.client.organization.update({ where: { id: "t_deleted" }, data: { deletedAt: NOW } });

    for (const id of ["t_none", "t_ended", "t_lapsed", "t_deleted", "t_unknown"]) {
      await expect(usage().reserveCost(costOf(id))).resolves.toBeNull();
    }

    await expect(d1.client.providerUsage.count()).resolves.toBe(0);
  });

  it("lets a run that is paid for halfway finish inside its cap", async () => {
    await seedOrganization(d1.client, "t_paid");
    await seedProduct(d1.client, "t_paid", "t_paid", { previewEndsAt: EARLIER });
    await seedSubscription(d1.client, "t_paid");

    await expect(usage().reserveCost(costOf("t_paid"))).resolves.toEqual(expect.any(String));
    await expect(usage().reserveCost(costOf("t_paid", { maxCostMicros: 91 }))).resolves.toBeNull();
  });

  it("opens an analysis only while the product of an onboarding is being built", async () => {
    await seedOrganization(d1.client, "t_1");
    await seedProduct(d1.client, "p_1", "t_1", { onboardingStep: "website" });
    const analysis = costOf("p_1", { kind: "analysis", operation: "profile.scrape" });

    await expect(usage().reserveCost(analysis)).resolves.toEqual(expect.any(String));
    await expect(usage().reserveCost(costOf("p_1"))).resolves.toBeNull();

    await d1.client.product.update({ where: { id: "p_1" }, data: { status: "ready" } });
    await expect(usage().reserveCost(analysis)).resolves.toBeNull();

    await d1.client.product.update({
      where: { id: "p_1" },
      data: { status: "building", onboardingStep: null },
    });
    await expect(usage().reserveCost(analysis)).resolves.toBeNull();
  });

  it("tells a run that has ended from one that only reached its cap", async () => {
    await seedPreview("t_open");
    await seedOrganization(d1.client, "t_ended");
    await seedProduct(d1.client, "t_ended", "t_ended", { previewEndsAt: NOW });
    await seedPreview("t_deleted");
    await d1.client.organization.update({ where: { id: "t_deleted" }, data: { deletedAt: NOW } });
    await seedOrganization(d1.client, "t_paid");
    await seedProduct(d1.client, "t_paid", "t_paid");
    await seedSubscription(d1.client, "t_paid");
    const isOpen = async (productId: string, kind: CostReservation["kind"] = "preview") =>
      usage().isUnpaidRunOpen({ kind, now: NOW, productId });

    await expect(usage().reserveCost(costOf("t_open", { maxCostMicros: 101 }))).resolves.toBeNull();
    await expect(isOpen("t_open")).resolves.toBe(true);
    await expect(isOpen("t_paid")).resolves.toBe(true);
    await expect(isOpen("t_open", "analysis")).resolves.toBe(false);

    for (const id of ["t_ended", "t_deleted", "t_unknown"]) {
      await expect(isOpen(id)).resolves.toBe(false);
    }
  });

  it.each(["building", "needs_description", "ready"] as const)(
    "opens a setup while onboarding lasts, also when the product is %s",
    async (status) => {
      await seedOrganization(d1.client, "t_1");
      await seedProduct(d1.client, "p_1", "t_1", { onboardingStep: "keywords", status });
      const setup = costOf("p_1", { kind: "setup", operation: "profile.keyword_ideas" });

      await expect(usage().reserveCost(setup)).resolves.toEqual(expect.any(String));
      await expect(d1.client.providerUsage.findMany()).resolves.toMatchObject([
        { operation: "setup:profile.keyword_ideas" },
      ]);

      await d1.client.product.update({ where: { id: "p_1" }, data: { onboardingStep: null } });
      await expect(usage().reserveCost(setup)).resolves.toBeNull();
    },
  );

  it("opens no setup for an organization whose plan ended", async () => {
    await seedOrganization(d1.client, "t_1");
    await seedProduct(d1.client, "p_1", "t_1", { onboardingStep: "keywords" });
    await seedSubscription(d1.client, "t_1", { status: "canceled" });

    await expect(usage().reserveCost(costOf("p_1", { kind: "setup" }))).resolves.toBeNull();
  });

  it("counts a setup apart from the analysis and the preview, and toward the day", async () => {
    await seedPreview("t_1");
    await d1.client.product.update({
      where: { id: "t_1" },
      data: { onboardingStep: "keywords", status: "building" },
    });
    const day = { capMicros: 350, since: EARLIER };
    const reserve = async (kind: CostReservation["kind"], maxCostMicros: number) =>
      usage().reserveCost(costOf("t_1", { day, kind, maxCostMicros }));

    for (const kind of ["setup", "analysis", "preview"] as const) {
      await expect(reserve(kind, 100)).resolves.toEqual(expect.any(String));
      await expect(reserve(kind, 1)).resolves.toBeNull();
    }

    await seedOrganization(d1.client, "t_2");
    await seedProduct(d1.client, "p_2", "t_2", { onboardingStep: "keywords" });
    const next = (maxCostMicros: number) => costOf("p_2", { day, kind: "setup", maxCostMicros });
    await expect(usage().reserveCost(next(51))).resolves.toBeNull();
    await expect(usage().reserveCost(next(50))).resolves.toEqual(expect.any(String));
  });

  it("frees what a call never answered for the run after a while, but not for the day", async () => {
    await seedOrganization(d1.client, "t_1");
    await seedProduct(d1.client, "p_1", "t_1", { onboardingStep: "keywords" });
    const since = new Date(EARLIER.getTime() - 60_000);
    const setup = costOf("p_1", {
      kind: "setup",
      day: { capMicros: 150, since },
      run: { capMicros: 100, since, unansweredSince: EARLIER },
    });
    const run = { kind: "setup", productId: "p_1", since, unansweredSince: EARLIER } as const;
    const lost = await usage().reserveCost({ ...setup, maxCostMicros: 60 });
    const settled = await usage().reserveCost({ ...setup, maxCostMicros: 40 });
    await usage().settleCost(settled ?? "", { costMicros: 40, units: 1 });
    await expect(usage().reserveCost({ ...setup, maxCostMicros: 1 })).resolves.toBeNull();

    await d1.client.providerUsage.updateMany({
      where: { id: { in: [lost ?? "", settled ?? ""] } },
      data: { createdAt: new Date(EARLIER.getTime() - 1) },
    });

    await expect(usage().costOfUnpaidRun(run)).resolves.toEqual({
      reservedMicros: 0,
      settledMicros: 40,
    });
    await expect(usage().reserveCost({ ...setup, maxCostMicros: 61 })).resolves.toBeNull();
    await expect(usage().reserveCost({ ...setup, maxCostMicros: 51 })).resolves.toBeNull();
    await expect(usage().reserveCost({ ...setup, maxCostMicros: 50 })).resolves.toEqual(
      expect.any(String),
    );
  });

  it("counts an analysis and a preview apart, and both toward the day", async () => {
    await seedPreview("t_1");
    await d1.client.product.update({ where: { id: "t_1" }, data: { onboardingStep: "website" } });
    const day = { capMicros: 150, since: EARLIER };
    const analysis = costOf("t_1", { day, kind: "analysis", maxCostMicros: 100 });

    await expect(usage().reserveCost(analysis)).resolves.toEqual(expect.any(String));
    await expect(
      usage().reserveCost(costOf("t_1", { day, maxCostMicros: 51 })),
    ).resolves.toBeNull();
    await expect(usage().reserveCost(costOf("t_1", { day, maxCostMicros: 50 }))).resolves.toEqual(
      expect.any(String),
    );
  });

  it("leaves unpaid runs out of the spend that slows paying organizations down", async () => {
    await seedPreview("t_1");
    await d1.client.product.update({
      where: { id: "t_1" },
      data: { onboardingStep: "keywords", status: "building" },
    });
    await usage().create({
      provider: "treg",
      operation: "posts",
      units: 1,
      costMicros: 7,
      createdAt: NOW,
    });

    for (const kind of ["analysis", "preview", "setup"] as const) {
      await expect(usage().reserveCost(costOf("t_1", { kind }))).resolves.not.toBeNull();
    }

    await expect(usage().costMicrosSince(EARLIER)).resolves.toBe(7);
  });

  it(
    "never passes the cap of a run or of the day, however many calls race",
    async () => {
      let run = 0;
      const call = fc.record({
        cost: fc.integer({ min: 1, max: 60 }),
        product: fc.integer({ min: 0, max: 2 }),
        settled: fc.option(fc.integer({ min: 0, max: 60 }), { nil: null }),
      });

      await fc.assert(
        fc.asyncProperty(
          fc.array(call, { minLength: 1, maxLength: 14 }),
          fc.integer({ min: 0, max: 150 }),
          fc.integer({ min: 0, max: 250 }),
          async (calls, runCap, dayCap) => {
            run += 1;
            await d1.client.providerUsage.deleteMany();
            const ids = [0, 1, 2].map((index) => `t_${String(run)}_${String(index)}`);
            await Promise.all(ids.map(seedPreview));
            const day = { capMicros: dayCap, since: EARLIER };

            await Promise.all(
              calls.map(async ({ cost, product, settled }) => {
                const reservation = await usage().reserveCost(
                  costOf(ids[product] ?? "", {
                    day,
                    maxCostMicros: cost,
                    run: { capMicros: runCap, since: EARLIER },
                  }),
                );

                if (reservation !== null && settled !== null) {
                  await usage().settleCost(reservation, {
                    costMicros: Math.min(settled, cost),
                    units: 1,
                  });
                }
              }),
            );

            const rows = await d1.client.providerUsage.findMany();
            const spent = (productId?: string) =>
              rows
                .filter((row) => productId === undefined || row.productId === productId)
                .reduce((total, { costMicros }) => total + costMicros, 0);
            expect(spent()).toBeLessThanOrEqual(dayCap);
            ids.forEach((id) => expect(spent(id)).toBeLessThanOrEqual(runCap));
          },
        ),
        { numRuns: 15 },
      );
    },
    PROPERTY_TIMEOUT_MS,
  );
});
