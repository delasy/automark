import { type ProductQueryOrigin, SignalSourceSchema } from "@huglead/storage-values";
import type { ProductQuery } from "@prisma/client";
import { Prisma } from "@prisma/client";
import * as z from "zod";
import { countChunked } from "../d1-columns.js";
import { payingSubscriberSql } from "./live-subscriber.js";
import { IdRowSchema, parseRawRows } from "./row-page.js";
import type { SignalQuery } from "./signal-query.repository.js";
import { toSignalQuery } from "./signal-query.repository.js";

export type ProductQueryWithQuery = ProductQuery & { query: SignalQuery };

interface SubscribeInput {
  now: Date;
  origin: ProductQueryOrigin;
  productId: string;
  queryId: string;
  organizationId: string;
}

interface DropInput {
  leadCount?: number;
  now: Date;
  productId: string;
  queryId: string;
}

interface RecordGradesInput {
  graded: number;
  leads: number;
  now: Date;
  productId: string;
  queryId: string;
}

interface StartedSearchInput {
  productId?: string;
  startedAfter: Date;
  organizationId: string;
}

interface BuyerSearchInput {
  productId?: string;
  organizationId: string;
}

const BuyerSearchRowSchema = z.object({
  gradedCount: z.number(),
  leadCount: z.number(),
  progress: z.enum(["not_run", "grading", "finished"]),
  queryId: z.string(),
  source: SignalSourceSchema,
});

export type BuyerSearch = z.infer<typeof BuyerSearchRowSchema>;

export interface DeadSearchLimits {
  gradeOverdueBefore: Date;
  noLeadSince: Date;
  sourceRanSince: Date;
}

interface ListWithDeadInput {
  limit: number;
  limits: DeadSearchLimits;
}

interface ClaimDeadInput {
  claimedAt: Date;
  limits: DeadSearchLimits;
  now: Date;
  productId: string;
}

interface DropClaimedInput {
  claimedAt: Date;
  now: Date;
  productId: string;
  queryIds: readonly string[];
}

const ofReadyProductSql = Prisma.sql`EXISTS (
  SELECT 1 FROM "product" p WHERE p."id" = pq."productId" AND p."status" = 'ready'
)`;

const lastSignOfLifeSql = Prisma.sql`max(
  pq."subscribedAt", coalesce(pq."lastLeadAt", pq."subscribedAt")
)`;

const isPhraseSql = Prisma.sql`json_extract(q."spec", '$.type') = 'phrase'`;

function canFindLeadsSql({
  gradeOverdueBefore,
  noLeadSince,
  sourceRanSince,
}: DeadSearchLimits): Prisma.Sql {
  return Prisma.sql`(
    ${payingSubscriberSql}
    AND ${ofReadyProductSql}
    AND EXISTS (
      SELECT 1 FROM "signal_query" q
      WHERE q."id" = pq."queryId" AND q."source" IN (
        SELECT ran."source" FROM "signal_query" ran WHERE ran."lastRunAt" >= ${sourceRanSince}
      )
    )
    AND NOT EXISTS (
      SELECT 1 FROM "signal_grade" g
      WHERE g."productId" = pq."productId" AND g."queryId" = pq."queryId"
        AND g."gradedAt" IS NULL
        AND g."createdAt" BETWEEN ${noLeadSince} AND ${gradeOverdueBefore}
    )
  )`;
}

function isDeadSql(limits: DeadSearchLimits): Prisma.Sql {
  return Prisma.sql`(
    ${lastSignOfLifeSql} <= ${limits.noLeadSince}
    AND EXISTS (SELECT 1 FROM "signal_query" q WHERE q."id" = pq."queryId" AND ${isPhraseSql})
    AND ${canFindLeadsSql(limits)}
  )`;
}

export interface ProductQueryDelegate {
  count(args: { where: Prisma.ProductQueryWhereInput }): Promise<number>;
  findMany(args: {
    where: { productId: string };
    include: { query: true };
    orderBy: { createdAt: "asc" };
  }): Promise<Prisma.ProductQueryGetPayload<{ include: { query: true } }>[]>;
  updateMany(args: {
    where: Prisma.ProductQueryWhereInput;
    data: Prisma.ProductQueryUncheckedUpdateManyInput;
  }): Promise<{ count: number }>;
}

export interface ProductQueryRepositoryParams {
  productQuery: ProductQueryDelegate;
  $executeRaw(query: Prisma.Sql): Promise<number>;
  $queryRaw<T = unknown>(query: Prisma.Sql): Promise<T>;
}

export class ProductQueryRepository {
  public constructor(private readonly prisma: ProductQueryRepositoryParams) {}

  public async subscribe(
    { now, origin, productId, queryId, organizationId }: SubscribeInput,
    tx: ProductQueryRepositoryParams = this.prisma,
  ): Promise<boolean> {
    const subscribed = await tx.$executeRaw(Prisma.sql`
      INSERT INTO "product_query" (
        "id", "organizationId", "productId", "queryId", "origin", "subscribedAt", "createdAt",
        "updatedAt"
      )
      VALUES (
        ${crypto.randomUUID()}, ${organizationId}, ${productId}, ${queryId}, ${origin}, ${now}, ${now}, ${now}
      )
      ON CONFLICT ("productId", "queryId") DO UPDATE SET
        "droppedAt" = NULL,
        "origin" = excluded."origin",
        "subscribedAt" = excluded."subscribedAt",
        "updatedAt" = excluded."updatedAt"
      WHERE "product_query"."droppedAt" IS NOT NULL
    `);

    return subscribed > 0;
  }

  public async drop(
    { leadCount, now, productId, queryId }: DropInput,
    tx: ProductQueryRepositoryParams = this.prisma,
  ): Promise<boolean> {
    const { count } = await tx.productQuery.updateMany({
      where: { productId, queryId, droppedAt: null, leadCount },
      data: { droppedAt: now },
    });

    return count > 0;
  }

  public async hasStartedForReadyProduct(
    { productId, startedAfter, organizationId }: StartedSearchInput,
    tx: ProductQueryRepositoryParams = this.prisma,
  ): Promise<boolean> {
    const started = await tx.productQuery.count({
      where: {
        organizationId,
        productId,
        droppedAt: null,
        createdAt: { gt: startedAfter },
        product: { status: "ready" },
      },
    });

    return started > 0;
  }

  public async listBuyerSearches(
    { productId, organizationId }: BuyerSearchInput,
    tx: ProductQueryRepositoryParams = this.prisma,
  ): Promise<BuyerSearch[]> {
    const ofProduct =
      productId === undefined ? Prisma.empty : Prisma.sql`AND pq."productId" = ${productId}`;
    const searches = await tx.$queryRaw(Prisma.sql`
      SELECT pq."gradedCount", pq."leadCount", pq."queryId", q."source",
        CASE
          WHEN q."lastRunAt" IS NULL THEN 'not_run'
          WHEN EXISTS (
            SELECT 1 FROM "signal_grade" g
            WHERE g."productId" = pq."productId" AND g."queryId" = pq."queryId"
              AND g."gradedAt" IS NULL
          ) THEN 'grading'
          ELSE 'finished'
        END AS "progress"
      FROM "product_query" pq
      JOIN "signal_query" q ON q."id" = pq."queryId"
      WHERE pq."organizationId" = ${organizationId} ${ofProduct}
        AND ${payingSubscriberSql}
        AND ${ofReadyProductSql}
        AND q."source" <> 'web'
        AND ${isPhraseSql}
    `);

    return parseRawRows("listBuyerSearches", BuyerSearchRowSchema, searches);
  }

  public async listProductIdsWithDead(
    { limit, limits }: ListWithDeadInput,
    tx: ProductQueryRepositoryParams = this.prisma,
  ): Promise<string[]> {
    const products = await tx.$queryRaw(Prisma.sql`
      SELECT pq."productId" AS "id" FROM "product_query" pq
      WHERE ${isDeadSql(limits)}
      GROUP BY pq."productId"
      ORDER BY min(${lastSignOfLifeSql}) ASC
      LIMIT ${limit}
    `);

    return parseRawRows("listProductIdsWithDead", IdRowSchema, products).map(({ id }) => id);
  }

  public async claimDead(
    { claimedAt, limits, now, productId }: ClaimDeadInput,
    tx: ProductQueryRepositoryParams = this.prisma,
  ): Promise<string[]> {
    const claimed = await tx.$queryRaw(Prisma.sql`
      UPDATE "product_query" AS pq SET "subscribedAt" = ${claimedAt}, "updatedAt" = ${now}
      WHERE pq."productId" = ${productId} AND ${isDeadSql(limits)}
      RETURNING "queryId" AS "id"
    `);

    return parseRawRows("claimDead", IdRowSchema, claimed).map(({ id }) => id);
  }

  public async dropClaimed(
    { claimedAt, now, productId, queryIds }: DropClaimedInput,
    tx: ProductQueryRepositoryParams = this.prisma,
  ): Promise<void> {
    await countChunked(queryIds, async (chunk) => {
      const { count } = await tx.productQuery.updateMany({
        where: {
          productId,
          queryId: { in: chunk },
          droppedAt: null,
          subscribedAt: claimedAt,
          OR: [{ lastLeadAt: null }, { lastLeadAt: { lt: claimedAt } }],
        },
        data: { droppedAt: now },
      });

      return count;
    });
  }

  public async restartClocks(
    now: Date,
    limits: DeadSearchLimits,
    tx: ProductQueryRepositoryParams = this.prisma,
  ): Promise<void> {
    await tx.$executeRaw(Prisma.sql`
      UPDATE "product_query" AS pq SET "subscribedAt" = ${now}, "updatedAt" = ${now}
      WHERE pq."droppedAt" IS NULL AND NOT ${canFindLeadsSql(limits)}
    `);
  }

  public async listByProductId(
    productId: string,
    tx: ProductQueryRepositoryParams = this.prisma,
  ): Promise<ProductQueryWithQuery[]> {
    const rows = await tx.productQuery.findMany({
      where: { productId },
      include: { query: true },
      orderBy: { createdAt: "asc" },
    });

    return rows.map((row) => ({ ...row, query: toSignalQuery(row.query) }));
  }

  public async recordGrades(
    { graded, leads, now, productId, queryId }: RecordGradesInput,
    tx: ProductQueryRepositoryParams = this.prisma,
  ): Promise<void> {
    await tx.productQuery.updateMany({
      where: { productId, queryId },
      data: {
        gradedCount: { increment: graded },
        leadCount: { increment: leads },
        ...(leads > 0 ? { lastLeadAt: now } : {}),
      },
    });
  }
}
