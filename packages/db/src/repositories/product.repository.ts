import type { BuyingEvent, ProductCompetitor } from "@huglead/storage-values";
import { BuyingEventSchema, ProductCompetitorSchema } from "@huglead/storage-values";
import type { Product as ProductRow } from "@prisma/client";
import { Prisma } from "@prisma/client";
import * as z from "zod";
import { decodeJsonColumn, decodeStringList } from "../d1-columns.js";
import { payingOrganization } from "./live-subscriber.js";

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
  trackedEvents: BuyingEvent[] | null;
}

export type Product = Omit<ProductRow, keyof ProductJsonColumns> & ProductJsonColumns;

export type ProductCreate = Pick<
  Prisma.ProductUncheckedCreateInput,
  "description" | "name" | "organizationId"
> & { id: string; url: string };

export type ProductUpdate = Omit<Prisma.ProductUncheckedUpdateManyInput, keyof ProductJsonColumns> &
  Partial<Omit<ProductJsonColumns, "trackedEvents">> & { trackedEvents?: BuyingEvent[] };

const CompetitorsSchema = z.array(ProductCompetitorSchema);
const TrackedEventsSchema = z.array(BuyingEventSchema).nullable();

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
    trackedEvents: decodeJsonColumn(
      "product.trackedEvents",
      TrackedEventsSchema,
      row.trackedEvents,
    ),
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

export function isOnboarding({
  onboardingStep,
  previewEndsAt,
}: Pick<Product, "onboardingStep" | "previewEndsAt">): boolean {
  return onboardingStep !== null || previewEndsAt !== null;
}

interface PaidOnboardingInput {
  limit: number;
  untouchedSince: Date;
}

export interface ProductDelegate {
  findFirst(args: {
    where: Prisma.ProductWhereInput;
    orderBy?: Prisma.ProductOrderByWithRelationInput;
  }): Promise<ProductRow | null>;
  findMany(args: {
    where: Prisma.ProductWhereInput;
    orderBy: Prisma.ProductOrderByWithRelationInput;
    take?: number;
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

  public async createIfOrganizationHasNone(
    { description, id, name, organizationId, url }: ProductCreate,
    tx: ProductRepositoryParams = this.prisma,
  ): Promise<boolean> {
    const now = new Date();
    const inserted = await tx.$executeRaw(Prisma.sql`
      INSERT INTO "product" (
        "id", "organizationId", "url", "name", "description", "competitors", "painPoints",
        "exclusions", "createdAt", "updatedAt"
      )
      SELECT ${id}, ${organizationId}, ${url}, ${name}, ${description ?? null}, '[]', '[]', '[]', ${now},
        ${now}
      WHERE NOT EXISTS (SELECT 1 FROM "product" WHERE "organizationId" = ${organizationId})
      ON CONFLICT DO NOTHING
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

  public async findByIdAndOrganizationId(
    id: string,
    organizationId: string,
    tx: ProductRepositoryParams = this.prisma,
  ): Promise<Product | null> {
    const row = await tx.product.findFirst({ where: { id, organizationId } });
    return row === null ? null : toProduct(row);
  }

  public async listByOrganizationId(
    organizationId: string,
    tx: ProductRepositoryParams = this.prisma,
  ): Promise<Product[]> {
    const rows = await tx.product.findMany({
      where: { organizationId },
      orderBy: { createdAt: "asc" },
    });
    return rows.map(toProduct);
  }

  public async listPaidInOnboarding(
    { limit, untouchedSince }: PaidOnboardingInput,
    tx: ProductRepositoryParams = this.prisma,
  ): Promise<Product[]> {
    const rows = await tx.product.findMany({
      where: {
        organization: payingOrganization,
        AND: [
          { OR: [{ onboardingStep: { not: null } }, { previewEndsAt: { not: null } }] },
          {
            OR: [
              { status: "ready" },
              { status: "needs_description", offer: { not: "" } },
              { status: "building", updatedAt: { lt: untouchedSince } },
            ],
          },
        ],
      },
      orderBy: { updatedAt: "asc" },
      take: limit,
    });

    return rows.map(toProduct);
  }

  public async update(
    id: string,
    data: ProductUpdate,
    tx: ProductRepositoryParams = this.prisma,
  ): Promise<Product> {
    return toProduct(await tx.product.update({ where: { id }, data: toUpdateData(data) }));
  }

  public async saveOnboardingStep(
    organizationId: string,
    step: string,
    tx: ProductRepositoryParams = this.prisma,
  ): Promise<void> {
    await tx.$executeRaw(Prisma.sql`
      UPDATE "product" SET "onboardingStep" = ${step}
      WHERE "organizationId" = ${organizationId} AND "onboardingStep" IS NOT NULL
    `);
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
