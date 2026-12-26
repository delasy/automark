import type { UsageProvider } from "@huglead/storage-values";
import type { ProviderUsage } from "@prisma/client";
import { Prisma } from "@prisma/client";
import { hasOpenPreviewSql, neverPaidSql, paysSql } from "./live-subscriber.js";
import { IdRowSchema, parseRawRows } from "./row-page.js";

export type ProviderUsageCreate = Omit<
  Prisma.ProviderUsageUncheckedCreateInput,
  "createdAt" | "id"
> & { createdAt?: Date };

const unpaidRunKinds = ["analysis", "preview", "setup"] as const;

export type UnpaidRunKind = (typeof unpaidRunKinds)[number];

interface SpendCap {
  capMicros: number;
  since: Date;
}

interface RunCap extends SpendCap {
  unansweredSince?: Date;
}

export interface CostReservation {
  day: SpendCap;
  kind: UnpaidRunKind;
  maxCostMicros: number;
  now: Date;
  operation: string;
  productId: string;
  provider: UsageProvider;
  queryId?: string;
  run: RunCap;
}

interface UnpaidRunInput {
  kind: UnpaidRunKind;
  productId: string;
  since: Date;
  unansweredSince?: Date;
}

type OpenRunInput = Pick<CostReservation, "kind" | "now" | "productId">;

export interface UnpaidRunCost {
  reservedMicros: number;
  settledMicros: number;
}

function operationPrefix(kind: UnpaidRunKind): string {
  return `${kind}:`;
}

const unpaidUsage = {
  OR: unpaidRunKinds.map((kind) => ({ operation: { startsWith: operationPrefix(kind) } })),
} satisfies Prisma.ProviderUsageWhereInput;

function ofKindSql(kind: UnpaidRunKind): Prisma.Sql {
  return Prisma.sql`u."operation" GLOB ${`${operationPrefix(kind)}*`}`;
}

function costSinceSql(since: Date, ofUsage: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`(
    SELECT coalesce(sum(u."costMicros"), 0) FROM "provider_usage" u
    WHERE u."createdAt" >= ${since} AND (${ofUsage})
  )`;
}

export function unpaidCostSinceSql(since: Date): Prisma.Sql {
  return costSinceSql(since, Prisma.join(unpaidRunKinds.map(ofKindSql), " OR "));
}

const isSetupOpenSql = Prisma.sql`(${neverPaidSql} AND p."onboardingStep" IS NOT NULL)`;

function isOpenSql(kind: UnpaidRunKind, now: Date): Prisma.Sql {
  switch (kind) {
    case "analysis":
      return Prisma.sql`(${isSetupOpenSql} AND p."status" = 'building')`;
    case "preview":
      return hasOpenPreviewSql(now);
    case "setup":
      return isSetupOpenSql;
  }
}

function openRunSql({ kind, now, productId }: OpenRunInput): Prisma.Sql {
  return Prisma.sql`
    FROM "product" p
    JOIN "organization" o ON o."id" = p."organizationId" AND o."deletedAt" IS NULL
    WHERE p."id" = ${productId} AND (${paysSql} OR ${isOpenSql(kind, now)})
  `;
}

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
  $queryRaw<T = unknown>(query: Prisma.Sql): Promise<T>;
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
    return this.sumCost({ createdAt: { gte: since }, NOT: unpaidUsage }, tx);
  }

  public async reserveCost(
    {
      day,
      kind,
      maxCostMicros,
      now,
      operation,
      productId,
      provider,
      queryId,
      run,
    }: CostReservation,
    tx: ProviderUsageRepositoryParams = this.prisma,
  ): Promise<string | null> {
    const id = crypto.randomUUID();
    const unanswered =
      run.unansweredSince === undefined
        ? Prisma.empty
        : Prisma.sql`AND (u."units" > 0 OR u."createdAt" >= ${run.unansweredSince})`;
    const ofRun = Prisma.sql`u."productId" = ${productId} AND ${ofKindSql(kind)} ${unanswered}`;
    const reserved = await tx.$executeRaw(Prisma.sql`
      INSERT INTO "provider_usage" (
        "id", "provider", "operation", "units", "costMicros", "queryId", "productId", "createdAt"
      )
      SELECT ${id}, ${provider}, ${`${operationPrefix(kind)}${operation}`}, 0, ${maxCostMicros},
        ${queryId ?? null}, p."id", ${now}
      ${openRunSql({ kind, now, productId })}
        AND ${costSinceSql(run.since, ofRun)} + ${maxCostMicros} <= ${run.capMicros}
        AND ${unpaidCostSinceSql(day.since)} + ${maxCostMicros} <= ${day.capMicros}
    `);

    return reserved > 0 ? id : null;
  }

  public async isUnpaidRunOpen(
    run: OpenRunInput,
    tx: ProviderUsageRepositoryParams = this.prisma,
  ): Promise<boolean> {
    const open = await tx.$queryRaw(Prisma.sql`SELECT p."id" ${openRunSql(run)}`);
    return parseRawRows("isUnpaidRunOpen", IdRowSchema, open).length > 0;
  }

  public async settleCost(
    id: string,
    cost: Pick<ProviderUsage, "costMicros" | "units">,
    tx: ProviderUsageRepositoryParams = this.prisma,
  ): Promise<void> {
    await tx.providerUsage.updateMany({ where: { id }, data: cost });
  }

  public async costOfUnpaidRun(
    { kind, productId, since, unansweredSince = since }: UnpaidRunInput,
    tx: ProviderUsageRepositoryParams = this.prisma,
  ): Promise<UnpaidRunCost> {
    const ofRun = {
      createdAt: { gte: since },
      operation: { startsWith: operationPrefix(kind) },
      productId,
    };
    const [reservedMicros, settledMicros] = await Promise.all([
      this.sumCost({ ...ofRun, createdAt: { gte: unansweredSince }, units: 0 }, tx),
      this.sumCost({ ...ofRun, units: { gt: 0 } }, tx),
    ]);

    return { reservedMicros, settledMicros };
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

  private async sumCost(
    where: Prisma.ProviderUsageWhereInput,
    tx: ProviderUsageRepositoryParams,
  ): Promise<number> {
    const { _sum: sum } = await tx.providerUsage.aggregate({ where, _sum: { costMicros: true } });
    return sum.costMicros ?? 0;
  }
}
