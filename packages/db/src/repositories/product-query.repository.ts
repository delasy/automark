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
  startedAfter: Date;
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

interface ListWithRejectedInput {
  limit: number;
  minRejected: number;
}

interface RejectedSearchInput {
  minRejected: number;
  productId: string;
}

interface DropRejectedInput extends RejectedSearchInput {
  now: Date;
  queryIds: readonly string[];
}

const RejectedCountRowSchema = z.object({ queryId: z.string(), rejected: z.number() });
const ShownCountRowSchema = z.object({ leadCount: z.number(), queryId: z.string() });

interface DropClaimedInput {
  claimedAt: Date;
  now: Date;
  productId: string;
  queryIds: readonly string[];
}

interface WantAgainInput {
  addedAt: Date;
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

function decidedLeadsSql(ofSearch: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`
    "lead" l CROSS JOIN "signal_grade" g
    WHERE ${ofSearch}
      AND l."status" IN ('contacted', 'replied', 'meeting', 'won', 'rejected')
      AND g."productId" = l."productId" AND g."signalId" = l."topSignalId"
  `;
}

const creatingQueryIdSql = Prisma.sql`(
  SELECT g."queryId" FROM "signal_grade" g
  JOIN "signal" s ON s."id" = g."signalId"
  WHERE g."leadId" = l."id" AND g."gradedAt" <= l."createdAt"
  ORDER BY g."gradedAt" DESC, s."postedAt" ASC
  LIMIT 1
)`;

function ofProductSql(productId: string): Prisma.Sql {
  return Prisma.sql`
    l."organizationId" = (SELECT p."organizationId" FROM "product" p WHERE p."id" = ${productId})
    AND l."productId" = ${productId}
  `;
}

function hiddenLeadsSql(ofLeads: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`
    SELECT l."productId", ${creatingQueryIdSql} AS "queryId", count(*) AS "hidden"
    FROM "lead" l
    WHERE ${ofLeads} AND l."status" = 'hidden'
    GROUP BY 1, 2
  `;
}

function shownLeadsSql(hidden: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`max(0, pq."leadCount" - coalesce(${hidden}, 0))`;
}

const isTurnedDownSql = Prisma.sql`(l."status" = 'rejected' AND l."sentChannel" IS NULL AND NOT EXISTS (
  SELECT 1 FROM "lead_event" e
  WHERE e."leadId" = l."id" AND e."type" IN ('contacted', 'replied', 'meeting', 'won')
))`;

function foundOnlyRejectedSql(minRejected: number): Prisma.Sql {
  return Prisma.sql`EXISTS (
    SELECT count(*) FROM ${decidedLeadsSql(Prisma.sql`
      l."organizationId" = pq."organizationId" AND l."productId" = pq."productId"
      AND g."queryId" = pq."queryId"
    `)}
    HAVING count(*) FILTER (
        WHERE ${isTurnedDownSql} AND l."statusChangedAt" >= pq."subscribedAt"
      ) >= ${minRejected}
      AND count(*) FILTER (WHERE NOT ${isTurnedDownSql}) = 0
  )`;
}

function isReplaceableSql(minRejected: number): Prisma.Sql {
  return Prisma.sql`(
    pq."leadCount" > 0
    AND ${payingSubscriberSql}
    AND ${ofReadyProductSql}
    AND EXISTS (SELECT 1 FROM "signal_query" q WHERE q."id" = pq."queryId" AND ${isPhraseSql})
    AND ${foundOnlyRejectedSql(minRejected)}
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
    if (leadCount === undefined) {
      const { count } = await tx.productQuery.updateMany({
        where: { productId, queryId, droppedAt: null },
        data: { droppedAt: now },
      });

      return count > 0;
    }

    const hidden = Prisma.sql`(
      SELECT h."hidden" FROM (${hiddenLeadsSql(ofProductSql(productId))}) h
      WHERE h."queryId" = pq."queryId"
    )`;
    const dropped = await tx.$executeRaw(Prisma.sql`
      UPDATE "product_query" AS pq SET "droppedAt" = ${now}, "updatedAt" = ${now}
      WHERE pq."productId" = ${productId} AND pq."queryId" = ${queryId}
        AND pq."droppedAt" IS NULL AND ${shownLeadsSql(hidden)} = ${leadCount}
    `);

    return dropped > 0;
  }

  public async wantAgain(
    { addedAt, productId, queryIds }: WantAgainInput,
    tx: ProductQueryRepositoryParams = this.prisma,
  ): Promise<void> {
    await countChunked(queryIds, async (chunk) => {
      const { count } = await tx.productQuery.updateMany({
        where: { productId, queryId: { in: chunk }, droppedAt: { lt: addedAt } },
        data: { subscribedAt: addedAt },
      });

      return count;
    });
  }

  public async hasStartedForReadyProduct(
    { startedAfter, organizationId }: StartedSearchInput,
    tx: ProductQueryRepositoryParams = this.prisma,
  ): Promise<boolean> {
    const started = await tx.productQuery.count({
      where: {
        organizationId,
        droppedAt: null,
        createdAt: { gt: startedAfter },
        product: { status: "ready" },
      },
    });

    return started > 0;
  }

  public async listBuyerSearches(
    organizationId: string,
    tx: ProductQueryRepositoryParams = this.prisma,
  ): Promise<BuyerSearch[]> {
    const searches = await tx.$queryRaw(Prisma.sql`
      SELECT pq."gradedCount", ${shownLeadsSql(Prisma.sql`h."hidden"`)} AS "leadCount",
        pq."queryId", q."source",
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
      LEFT JOIN (${hiddenLeadsSql(Prisma.sql`l."organizationId" = ${organizationId}`)}) h
        ON h."productId" = pq."productId" AND h."queryId" = pq."queryId"
      WHERE pq."organizationId" = ${organizationId}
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

  public async listProductIdsWithRejected(
    { limit, minRejected }: ListWithRejectedInput,
    tx: ProductQueryRepositoryParams = this.prisma,
  ): Promise<string[]> {
    const products = await tx.$queryRaw(Prisma.sql`
      SELECT DISTINCT pq."productId" AS "id" FROM "product_query" pq
      WHERE ${isReplaceableSql(minRejected)}
      LIMIT ${limit}
    `);

    return parseRawRows("listProductIdsWithRejected", IdRowSchema, products).map(({ id }) => id);
  }

  public async listRejectedIds(
    { minRejected, productId }: RejectedSearchInput,
    tx: ProductQueryRepositoryParams = this.prisma,
  ): Promise<string[]> {
    const searches = await tx.$queryRaw(Prisma.sql`
      SELECT pq."queryId" AS "id" FROM "product_query" pq
      WHERE pq."productId" = ${productId} AND ${isReplaceableSql(minRejected)}
    `);

    return parseRawRows("listRejectedIds", IdRowSchema, searches).map(({ id }) => id);
  }

  public async hasOnlyRejected(
    { minRejected, productId, queryId }: RejectedSearchInput & { queryId: string },
    tx: ProductQueryRepositoryParams = this.prisma,
  ): Promise<boolean> {
    const searches = await tx.$queryRaw(Prisma.sql`
      SELECT pq."queryId" AS "id" FROM "product_query" pq
      WHERE pq."productId" = ${productId} AND pq."queryId" = ${queryId}
        AND ${foundOnlyRejectedSql(minRejected)}
    `);

    return parseRawRows("hasOnlyRejected", IdRowSchema, searches).length > 0;
  }

  public async dropRejected(
    { minRejected, now, productId, queryIds }: DropRejectedInput,
    tx: ProductQueryRepositoryParams = this.prisma,
  ): Promise<void> {
    await countChunked(queryIds, async (chunk) =>
      tx.$executeRaw(Prisma.sql`
        UPDATE "product_query" AS pq SET "droppedAt" = ${now}, "updatedAt" = ${now}
        WHERE pq."productId" = ${productId} AND pq."queryId" IN (${Prisma.join(chunk)})
          AND pq."droppedAt" IS NULL AND ${foundOnlyRejectedSql(minRejected)}
      `),
    );
  }

  public async countRejected(
    { id: productId, organizationId }: Readonly<Record<"id" | "organizationId", string>>,
    tx: ProductQueryRepositoryParams = this.prisma,
  ): Promise<Map<string, number>> {
    const rows = await tx.$queryRaw(Prisma.sql`
      SELECT g."queryId", count(*) AS "rejected" FROM ${decidedLeadsSql(Prisma.sql`
        l."organizationId" = ${organizationId} AND l."productId" = ${productId}
        AND g."queryId" IS NOT NULL AND ${isTurnedDownSql}
      `)}
      GROUP BY g."queryId"
    `);

    return new Map(
      parseRawRows("countRejected", RejectedCountRowSchema, rows).map(({ queryId, rejected }) => [
        queryId,
        rejected,
      ]),
    );
  }

  public async restartClocks(
    now: Date,
    limits: DeadSearchLimits,
    tx: ProductQueryRepositoryParams = this.prisma,
  ): Promise<void> {
    await tx.$executeRaw(Prisma.sql`
      UPDATE "product_query" AS pq SET "lastLeadAt" = ${now}, "updatedAt" = ${now}
      WHERE pq."droppedAt" IS NULL AND NOT ${canFindLeadsSql(limits)}
    `);
  }

  public async listByProductId(
    productId: string,
    tx: ProductQueryRepositoryParams = this.prisma,
  ): Promise<ProductQueryWithQuery[]> {
    const [rows, counts] = await Promise.all([
      tx.productQuery.findMany({
        where: { productId },
        include: { query: true },
        orderBy: { createdAt: "asc" },
      }),
      tx.$queryRaw(Prisma.sql`
        SELECT pq."queryId", ${shownLeadsSql(Prisma.sql`h."hidden"`)} AS "leadCount"
        FROM (${hiddenLeadsSql(ofProductSql(productId))}) h
        JOIN "product_query" pq ON pq."productId" = h."productId" AND pq."queryId" = h."queryId"
      `),
    ]);
    const shown = new Map(
      parseRawRows("listByProductId", ShownCountRowSchema, counts).map(({ leadCount, queryId }) => [
        queryId,
        leadCount,
      ]),
    );

    return rows.map((row) => ({
      ...row,
      leadCount: shown.get(row.queryId) ?? row.leadCount,
      query: toSignalQuery(row.query),
    }));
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
