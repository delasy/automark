import type { ProductCompetitor, ProductStatus } from "@huglead/storage-values";
import { ProductCompetitorSchema } from "@huglead/storage-values";
import type { Product as ProductRow } from "@prisma/client";
import { Prisma } from "@prisma/client";
import * as z from "zod";
import { collectChunked, decodeJsonColumn, decodeStringList } from "../d1-columns.js";

const stringListColumns = [
  "painPoints",
  "exclusions",
  "keyFeatures",
  "socialProof",
  "targetTitles",
  "targetIndustries",
  "targetLocations",
  "targetCompanyTypes",
  "targetCompanySizes",
  "keywords",
] as const;

type StringListColumn = (typeof stringListColumns)[number];

interface ProductJsonColumns extends Record<StringListColumn, string[]> {
  competitors: ProductCompetitor[];
}

export type Product = Omit<ProductRow, keyof ProductJsonColumns> & ProductJsonColumns;

export type ProductCreate = Pick<
  Prisma.ProductUncheckedCreateInput,
  "description" | "name" | "teamId" | "url"
> & { id: string; slug: string; status: ProductStatus };

export interface TeamProductsGuard {
  knownUrls: readonly string[];
  limit: number;
}

export type ProductUpdate = Omit<Prisma.ProductUncheckedUpdateManyInput, keyof ProductJsonColumns> &
  Partial<ProductJsonColumns>;

const CompetitorsSchema = z.array(ProductCompetitorSchema);

function decodeCompetitors(value: unknown): ProductCompetitor[] {
  return decodeJsonColumn("product.competitors", CompetitorsSchema, value);
}

function decodeListColumn(column: StringListColumn, value: unknown): string[] {
  return decodeStringList(`product.${column}`, value);
}

function toProduct(row: ProductRow): Product {
  return {
    ...row,
    competitors: decodeCompetitors(row.competitors),
    painPoints: decodeListColumn("painPoints", row.painPoints),
    exclusions: decodeListColumn("exclusions", row.exclusions),
    keyFeatures: decodeListColumn("keyFeatures", row.keyFeatures),
    socialProof: decodeListColumn("socialProof", row.socialProof),
    targetTitles: decodeListColumn("targetTitles", row.targetTitles),
    targetIndustries: decodeListColumn("targetIndustries", row.targetIndustries),
    targetLocations: decodeListColumn("targetLocations", row.targetLocations),
    targetCompanyTypes: decodeListColumn("targetCompanyTypes", row.targetCompanyTypes),
    targetCompanySizes: decodeListColumn("targetCompanySizes", row.targetCompanySizes),
    keywords: decodeListColumn("keywords", row.keywords),
  };
}

function toUpdateData(data: ProductUpdate): Prisma.ProductUncheckedUpdateManyInput {
  const { competitors } = data;
  const lists: Partial<Record<StringListColumn, string[]>> = {};

  for (const column of stringListColumns) {
    if (data[column] !== undefined) {
      lists[column] = decodeListColumn(column, data[column]);
    }
  }

  return {
    ...data,
    ...(competitors === undefined ? {} : { competitors: decodeCompetitors(competitors) }),
    ...lists,
  };
}

export interface ProductDelegate {
  count(args: { where: Prisma.ProductWhereInput }): Promise<number>;
  deleteMany(args: { where: { id: string } }): Promise<{ count: number }>;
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
    { description, id, name, slug, status, teamId, url }: ProductCreate,
    { knownUrls, limit }: TeamProductsGuard,
    tx: ProductRepositoryParams = this.prisma,
  ): Promise<boolean> {
    const now = new Date();
    const inserted = await tx.$executeRaw(Prisma.sql`
      INSERT INTO "product" (
        "id", "teamId", "url", "slug", "name", "description", "status", "competitors",
        "painPoints", "exclusions", "createdAt", "updatedAt"
      )
      SELECT ${id}, ${teamId}, ${url ?? null}, ${slug}, ${name}, ${description ?? null}, ${status},
        '[]', '[]', '[]', ${now}, ${now}
      WHERE (SELECT count(*) FROM "product" WHERE "teamId" = ${teamId}) < ${limit}
        AND NOT EXISTS (
          SELECT 1 FROM "product"
          WHERE "teamId" = ${teamId} AND "url" IS NOT NULL
            AND "url" NOT IN (SELECT "value" FROM json_each(${JSON.stringify(knownUrls)}))
        )
      ON CONFLICT DO NOTHING
    `);

    return inserted > 0;
  }

  public async delete(id: string, tx: ProductRepositoryParams = this.prisma): Promise<void> {
    await tx.product.deleteMany({ where: { id } });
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

  public async isSlugTaken(
    slug: string,
    exceptId?: string,
    tx: ProductRepositoryParams = this.prisma,
  ): Promise<boolean> {
    return (await tx.product.count({ where: { slug, id: { not: exceptId } } })) > 0;
  }

  public async listByTeamId(
    teamId: string,
    tx: ProductRepositoryParams = this.prisma,
  ): Promise<Product[]> {
    const rows = await tx.product.findMany({ where: { teamId }, orderBy: { createdAt: "asc" } });
    return rows.map(toProduct);
  }

  public async listByTeamIds(
    teamIds: readonly string[],
    tx: ProductRepositoryParams = this.prisma,
  ): Promise<Product[]> {
    const rows = await collectChunked(teamIds, async (chunk) =>
      tx.product.findMany({ where: { teamId: { in: chunk } }, orderBy: { createdAt: "asc" } }),
    );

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
