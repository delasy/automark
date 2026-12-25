import type { UsageProvider } from "@huglead/storage-values";
import type { ProviderUsage } from "@prisma/client";
import { Prisma } from "@prisma/client";

export type ProviderUsageCreate = Omit<
  Prisma.ProviderUsageUncheckedCreateInput,
  "createdAt" | "id"
> & { createdAt?: Date };

export interface OrganizationCostReservation {
  capMicros: number;
  id: string;
  maxCostMicros: number;
  now: Date;
  operation: string;
  productId: string;
  provider: UsageProvider;
  queryId?: string;
  since: Date;
}

export interface ProviderUsageDelegate {
  aggregate(args: {
    where: Prisma.ProviderUsageWhereInput;
    _sum: { costMicros: true };
  }): Promise<{ _sum: { costMicros: number | null } }>;
  findUnique(args: { where: { id: string } }): Promise<ProviderUsage | null>;
  updateMany(args: {
    where: { id: string };
    data: Pick<ProviderUsage, "costMicros" | "units">;
  }): Promise<{ count: number }>;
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

  public async findById(
    id: string,
    tx: ProviderUsageRepositoryParams = this.prisma,
  ): Promise<ProviderUsage | null> {
    return tx.providerUsage.findUnique({ where: { id } });
  }

  public async reserveOrganizationCost(
    {
      capMicros,
      id,
      maxCostMicros,
      now,
      operation,
      productId,
      provider,
      queryId,
      since,
    }: OrganizationCostReservation,
    tx: ProviderUsageRepositoryParams = this.prisma,
  ): Promise<boolean> {
    const reserved = await tx.$executeRaw(Prisma.sql`
      INSERT INTO "provider_usage" (
        "id", "provider", "operation", "units", "costMicros", "queryId", "productId", "createdAt"
      )
      SELECT ${id}, ${provider}, ${operation}, 0, ${maxCostMicros}, ${queryId ?? null}, p."id", ${now}
      FROM "product" p
      WHERE p."id" = ${productId}
        AND ${maxCostMicros} + (
          SELECT coalesce(sum(u."costMicros"), 0)
          FROM "provider_usage" u
          JOIN "product" s ON s."id" = u."productId"
          WHERE s."organizationId" = p."organizationId"
            AND u."operation" = ${operation}
            AND u."createdAt" >= ${since}
            AND u."id" <> ${id}
        ) <= ${capMicros}
      ON CONFLICT ("id") DO UPDATE SET
        "costMicros" = excluded."costMicros",
        "createdAt" = excluded."createdAt"
    `);

    return reserved > 0;
  }

  public async settleCost(
    id: string,
    cost: Pick<ProviderUsage, "costMicros" | "units">,
    tx: ProviderUsageRepositoryParams = this.prisma,
  ): Promise<void> {
    await tx.providerUsage.updateMany({ where: { id }, data: cost });
  }
}
