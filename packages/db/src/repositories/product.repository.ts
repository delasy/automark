import type { ProductCompetitor } from "@huglead/storage-values";
import { ProductCompetitorSchema } from "@huglead/storage-values";
import type { Prisma, Product as ProductRow } from "@prisma/client";
import * as z from "zod";
import { decodeJsonColumn, decodeStringList } from "../d1-columns.js";

interface ProductJsonColumns {
  competitors: ProductCompetitor[];
  painPoints: string[];
  exclusions: string[];
}

export type Product = Omit<ProductRow, keyof ProductJsonColumns> & ProductJsonColumns;

export type ProductCreate = Omit<Prisma.ProductCreateManyInput, keyof ProductJsonColumns> &
  ProductJsonColumns;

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

function withDecodedColumns<T extends Record<keyof ProductJsonColumns, unknown>>(
  product: T,
): Omit<T, keyof ProductJsonColumns> & ProductJsonColumns {
  return {
    ...product,
    competitors: decodeCompetitors(product.competitors),
    painPoints: decodePainPoints(product.painPoints),
    exclusions: decodeExclusions(product.exclusions),
  };
}

function toProduct(row: ProductRow): Product {
  return withDecodedColumns(row);
}

export interface ProductDelegate {
  create(args: { data: Prisma.ProductUncheckedCreateInput }): Promise<ProductRow>;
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
    data: Prisma.ProductUncheckedUpdateInput;
  }): Promise<ProductRow>;
}

export interface ProductRepositoryParams {
  product: ProductDelegate;
}

export class ProductRepository {
  public constructor(private readonly prisma: ProductRepositoryParams) {}

  public async create(
    data: ProductCreate,
    tx: ProductRepositoryParams = this.prisma,
  ): Promise<Product> {
    return toProduct(await tx.product.create({ data: withDecodedColumns(data) }));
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
    const { competitors, painPoints, exclusions } = data;
    const row = await tx.product.update({
      where: { id },
      data: {
        ...data,
        ...(competitors === undefined ? {} : { competitors: decodeCompetitors(competitors) }),
        ...(painPoints === undefined ? {} : { painPoints: decodePainPoints(painPoints) }),
        ...(exclusions === undefined ? {} : { exclusions: decodeExclusions(exclusions) }),
      },
    });

    return toProduct(row);
  }
}
