import { describe, expect, it } from "vitest";
import { ProviderUsageRepository } from "../../src/repositories/provider-usage.repository.js";
import { seedOrganization, seedProduct, seedQuery } from "../helpers/d1-fixtures.js";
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
