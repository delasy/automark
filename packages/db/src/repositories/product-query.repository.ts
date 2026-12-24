import type { ProductQuery } from "@prisma/client";
import { Prisma } from "@prisma/client";
import type { SignalQuery } from "./signal-query.repository.js";
import { toSignalQuery } from "./signal-query.repository.js";

export type ProductQueryWithQuery = ProductQuery & { query: SignalQuery };

interface SubscribeInput {
  now: Date;
  productId: string;
  queryId: string;
  teamId: string;
}

interface DropInput {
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

export interface ProductQueryDelegate {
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
}

export class ProductQueryRepository {
  public constructor(private readonly prisma: ProductQueryRepositoryParams) {}

  public async subscribe(
    { now, productId, queryId, teamId }: SubscribeInput,
    tx: ProductQueryRepositoryParams = this.prisma,
  ): Promise<void> {
    await tx.$executeRaw(Prisma.sql`
      INSERT INTO "product_query" (
        "id", "teamId", "productId", "queryId", "subscribedAt", "createdAt", "updatedAt"
      )
      VALUES (${crypto.randomUUID()}, ${teamId}, ${productId}, ${queryId}, ${now}, ${now}, ${now})
      ON CONFLICT ("productId", "queryId") DO UPDATE SET
        "droppedAt" = NULL,
        "subscribedAt" = excluded."subscribedAt",
        "updatedAt" = excluded."updatedAt"
      WHERE "product_query"."droppedAt" IS NOT NULL
    `);
  }

  public async drop(
    { now, productId, queryId }: DropInput,
    tx: ProductQueryRepositoryParams = this.prisma,
  ): Promise<boolean> {
    const { count } = await tx.productQuery.updateMany({
      where: { productId, queryId, droppedAt: null },
      data: { droppedAt: now },
    });

    return count > 0;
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
