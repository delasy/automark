import { describe, expect, it } from "vitest";
import { ProviderUsageRepository } from "../../src/repositories/provider-usage.repository.js";
import { seedQuery } from "../helpers/d1-fixtures.js";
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
});
