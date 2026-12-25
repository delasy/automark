import { Prisma } from "@prisma/client";
import * as z from "zod";
import { D1DateSchema } from "../d1-columns.js";
import { hasOpenPreviewSql, neverPaidSql, paysSql } from "./live-subscriber.js";
import { parseRawRows } from "./row-page.js";

const PAYING_OR_PREVIEWING_PER_QUERY = 20;

const FlagSchema = z.union([z.literal(0), z.literal(1)]).transform((value) => value === 1);

const ProductAccessRowSchema = z.object({
  hasNeverPaid: FlagSchema,
  isOnboarding: FlagSchema,
  isPaying: FlagSchema,
  leadCount: z.number(),
  organizationId: z.string(),
  previewEndsAt: D1DateSchema.nullable(),
  productId: z.string(),
  updatedAt: D1DateSchema,
});

export type ProductAccess = z.infer<typeof ProductAccessRowSchema>;

interface SubscriberInput {
  previewEndsAfter: Date;
  queryId: string;
}

function accessColumns(countedLeads: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`
    p."id" AS "productId", p."organizationId", p."previewEndsAt", p."updatedAt",
    p."onboardingStep" IS NOT NULL AS "isOnboarding",
    ${paysSql} AS "isPaying", ${neverPaidSql} AS "hasNeverPaid",
    CASE WHEN ${paysSql} THEN 0 ELSE (
      SELECT count(*) FROM "lead" l
      WHERE l."productId" = p."id" AND l."status" <> 'hidden' ${countedLeads}
    ) END AS "leadCount"
  `;
}

const ownerSql = Prisma.sql`
  JOIN "organization" o ON o."id" = p."organizationId" AND o."deletedAt" IS NULL
`;

export interface EngineAccessRepositoryParams {
  $queryRaw<T = unknown>(query: Prisma.Sql): Promise<T>;
}

export class EngineAccessRepository {
  public constructor(private readonly prisma: EngineAccessRepositoryParams) {}

  public async ofProduct(
    productId: string,
    tx: EngineAccessRepositoryParams = this.prisma,
  ): Promise<ProductAccess | null> {
    const rows = await tx.$queryRaw(Prisma.sql`
      SELECT ${accessColumns(Prisma.empty)} FROM "product" p ${ownerSql}
      WHERE p."id" = ${productId}
    `);

    return parseRawRows("ofProduct", ProductAccessRowSchema, rows)[0] ?? null;
  }

  public async ofLead(
    leadId: string,
    tx: EngineAccessRepositoryParams = this.prisma,
  ): Promise<ProductAccess | null> {
    const earlierLeads = Prisma.sql`
      AND (l."createdAt", l."id") < (counted."createdAt", counted."id")
    `;
    const rows = await tx.$queryRaw(Prisma.sql`
      SELECT ${accessColumns(earlierLeads)} FROM "lead" counted
      JOIN "product" p ON p."id" = counted."productId" ${ownerSql}
      WHERE counted."id" = ${leadId}
    `);

    return parseRawRows("ofLead", ProductAccessRowSchema, rows)[0] ?? null;
  }

  public async ofQuery(
    { previewEndsAfter, queryId }: SubscriberInput,
    tx: EngineAccessRepositoryParams = this.prisma,
  ): Promise<ProductAccess[]> {
    const rows = await tx.$queryRaw(Prisma.sql`
      SELECT ${accessColumns(Prisma.empty)} FROM "product_query" pq
      JOIN "product" p ON p."id" = pq."productId" ${ownerSql}
      WHERE pq."queryId" = ${queryId} AND pq."droppedAt" IS NULL AND p."status" <> 'paused'
        AND (${paysSql} OR ${hasOpenPreviewSql(previewEndsAfter)})
      ORDER BY "isPaying" DESC, p."previewEndsAt" ASC
      LIMIT ${PAYING_OR_PREVIEWING_PER_QUERY}
    `);

    return parseRawRows("ofQuery", ProductAccessRowSchema, rows);
  }
}
