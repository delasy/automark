import type { ProductCompetitor } from "@huglead/storage-values";
import { ProductCompetitorSchema } from "@huglead/storage-values";
import type { Product as ProductRow } from "@prisma/client";
import { Prisma } from "@prisma/client";
import * as z from "zod";
import { decodeJsonColumn, decodeStringList } from "../d1-columns.js";

interface ProductJsonColumns {
  competitors: ProductCompetitor[];
  painPoints: string[];
  exclusions: string[];
}

export type Product = Omit<ProductRow, keyof ProductJsonColumns> & ProductJsonColumns;

export type ProductCreate = Pick<
  Prisma.ProductUncheckedCreateInput,
  "description" | "name" | "teamId" | "url"
> & { id: string };

export type ProductUpdate = Omit<Prisma.ProductUncheckedUpdateManyInput, keyof ProductJsonColumns> &
  Partial<ProductJsonColumns>;

const CompetitorsSchema = z.array(ProductCompetitorSchema);

function decodeCompetitors(value: unknown): ProductCompetitor[] {
  return decodeJsonColumn("product.competitors", CompetitorsSchema, value);
}

function decodePainPoints(value: unknown): string[] {
  return decodeStringList("product.painPoints", value);
}

function decodeExclusions(value: unknown): string[] {
  return decodeStringList("product.exclusions", value);
}

function toProduct(row: ProductRow): Product {
  return {
    ...row,
    competitors: decodeCompetitors(row.competitors),
    painPoints: decodePainPoints(row.painPoints),
    exclusions: decodeExclusions(row.exclusions),
  };
}

function toUpdateData(data: ProductUpdate): Prisma.ProductUncheckedUpdateManyInput {
  const { competitors, painPoints, exclusions } = data;

  return {
    ...data,
    ...(competitors === undefined ? {} : { competitors: decodeCompetitors(competitors) }),
    ...(painPoints === undefined ? {} : { painPoints: decodePainPoints(painPoints) }),
    ...(exclusions === undefined ? {} : { exclusions: decodeExclusions(exclusions) }),
  };
}

export interface ProductDelegate {
  findFirst(args: {
    where: Prisma.ProductWhereInput;
    orderBy?: Prisma.ProductOrderByWithRelationInput;
  }): Promise<ProductRow | null>;
  findMany(args: {
    where: Prisma.ProductWhereInput;
    orderBy: Prisma.ProductOrderByWithRelationInput;
  }): Promise<ProductRow[]>;
  update(args: {
    where: { id: string };
    data: Prisma.ProductUncheckedUpdateManyInput;
  }): Promise<ProductRow>;
  updateManyAndReturn(args: {
    where: Prisma.ProductWhereInput;
    data: Prisma.ProductUncheckedUpdateManyInput;
  }): Promise<ProductRow[]>;
}

export interface ProductRepositoryParams {
  product: ProductDelegate;
  $executeRaw(query: Prisma.Sql): Promise<number>;
}

export class ProductRepository {
  public constructor(private readonly prisma: ProductRepositoryParams) {}

  public async createWithinLimit(
    { description, id, name, teamId, url }: ProductCreate,
    limit: number,
    tx: ProductRepositoryParams = this.prisma,
  ): Promise<boolean> {
    const now = new Date();
    const inserted = await tx.$executeRaw(Prisma.sql`
      INSERT INTO "product" (
        "id", "teamId", "url", "name", "description", "competitors", "painPoints", "exclusions",
        "createdAt", "updatedAt"
      )
      SELECT ${id}, ${teamId}, ${url}, ${name}, ${description ?? null}, '[]', '[]', '[]', ${now},
        ${now}
      WHERE (SELECT count(*) FROM "product" WHERE "teamId" = ${teamId}) < ${limit}
      ON CONFLICT ("id") DO NOTHING
    `);

    return inserted > 0;
  }

  public async findById(
    id: string,
    tx: ProductRepositoryParams = this.prisma,
  ): Promise<Product | null> {
    const row = await tx.product.findFirst({ where: { id } });
    return row === null ? null : toProduct(row);
  }

  public async findByIdAndTeamId(
    id: string,
    teamId: string,
    tx: ProductRepositoryParams = this.prisma,
  ): Promise<Product | null> {
    const row = await tx.product.findFirst({ where: { id, teamId } });
    return row === null ? null : toProduct(row);
  }

  public async findByTeamIdAndUrl(
    teamId: string,
    url: string,
    tx: ProductRepositoryParams = this.prisma,
  ): Promise<Product | null> {
    const row = await tx.product.findFirst({
      where: { teamId, url },
      orderBy: { createdAt: "asc" },
    });

    return row === null ? null : toProduct(row);
  }

  public async listByTeamId(
    teamId: string,
    tx: ProductRepositoryParams = this.prisma,
  ): Promise<Product[]> {
    const rows = await tx.product.findMany({ where: { teamId }, orderBy: { createdAt: "asc" } });
    return rows.map(toProduct);
  }

  public async update(
    id: string,
    data: ProductUpdate,
    tx: ProductRepositoryParams = this.prisma,
  ): Promise<Product> {
    return toProduct(await tx.product.update({ where: { id }, data: toUpdateData(data) }));
  }

  public async updateIfUnchanged(
    { id, updatedAt }: Pick<Product, "id" | "updatedAt">,
    data: ProductUpdate,
    tx: ProductRepositoryParams = this.prisma,
  ): Promise<Product | null> {
    const [row] = await tx.product.updateManyAndReturn({
      where: { id, updatedAt },
      data: {
        ...toUpdateData(data),
        updatedAt: new Date(Math.max(Date.now(), updatedAt.getTime() + 1)),
      },
    });

    return row === undefined ? null : toProduct(row);
  }
}
