import { Prisma } from "@prisma/client";

export type ProviderUsageCreate = Omit<
  Prisma.ProviderUsageUncheckedCreateInput,
  "createdAt" | "id"
> & { createdAt?: Date };

export interface ProviderUsageDelegate {
  aggregate(args: {
    where: Prisma.ProviderUsageWhereInput;
    _sum: { costMicros: true };
  }): Promise<{ _sum: { costMicros: number | null } }>;
}

export interface ProviderUsageRepositoryParams {
  providerUsage: ProviderUsageDelegate;
  $executeRaw(query: Prisma.Sql): Promise<number>;
}

export class ProviderUsageRepository {
  public constructor(private readonly prisma: ProviderUsageRepositoryParams) {}

  public async create(
    {
      costMicros,
      createdAt = new Date(),
      operation,
      productId = null,
      provider,
      queryId = null,
      units,
    }: ProviderUsageCreate,
    tx: ProviderUsageRepositoryParams = this.prisma,
  ): Promise<void> {
    await tx.$executeRaw(Prisma.sql`
      INSERT INTO "provider_usage" (
        "id", "provider", "operation", "units", "costMicros", "queryId", "productId", "createdAt"
      )
      VALUES (
        ${crypto.randomUUID()}, ${provider}, ${operation}, ${units}, ${costMicros}, ${queryId},
        (SELECT "id" FROM "product" WHERE "id" = ${productId}), ${createdAt}
      )
    `);
  }

  public async costMicrosSince(
    since: Date,
    tx: ProviderUsageRepositoryParams = this.prisma,
  ): Promise<number> {
    const { _sum: sum } = await tx.providerUsage.aggregate({
      where: { createdAt: { gte: since } },
      _sum: { costMicros: true },
    });

    return sum.costMicros ?? 0;
  }
}
