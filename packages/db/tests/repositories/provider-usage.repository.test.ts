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
});
