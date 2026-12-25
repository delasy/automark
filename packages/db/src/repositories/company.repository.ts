import type { Company } from "@prisma/client";
import { Prisma } from "@prisma/client";
import { collectChunked } from "../d1-columns.js";

export type CompanyFacts = Pick<
  Company,
  "country" | "description" | "industry" | "location" | "name" | "size" | "type"
>;

export type CompanyIdentity = { domain: string } | { linkedinUrl: string };

export interface CompanyLookup {
  domain: string | null;
  enrichedAt: Date;
  facts: CompanyFacts | null;
  linkedinUrl: string | null;
}

export interface CompanyKeys {
  domains: readonly string[];
  ids: readonly string[];
  linkedinUrls: readonly string[];
}

export interface CompanyDelegate {
  findFirst(args: {
    where: Prisma.CompanyWhereInput;
    orderBy: Prisma.CompanyOrderByWithRelationInput[];
  }): Promise<Company | null>;
  findMany(args: { where: Prisma.CompanyWhereInput }): Promise<Company[]>;
  findUnique(args: { where: { id: string } }): Promise<Company | null>;
  updateMany(args: {
    where: Prisma.CompanyWhereInput;
    data: Prisma.CompanyUncheckedUpdateManyInput;
  }): Promise<{ count: number }>;
}

export interface CompanyRepositoryParams {
  company: CompanyDelegate;
  $executeRaw(query: Prisma.Sql): Promise<number>;
}

export class CompanyRepository {
  public constructor(private readonly prisma: CompanyRepositoryParams) {}

  public async findById(
    id: string,
    tx: CompanyRepositoryParams = this.prisma,
  ): Promise<Company | null> {
    return tx.company.findUnique({ where: { id } });
  }

  public async findOrCreate(
    identity: CompanyIdentity,
    tx: CompanyRepositoryParams = this.prisma,
  ): Promise<Company> {
    const [column, value] =
      "domain" in identity
        ? [Prisma.sql`"domain"`, identity.domain]
        : [Prisma.sql`"linkedinUrl"`, identity.linkedinUrl];
    const now = new Date();

    await tx.$executeRaw(Prisma.sql`
      INSERT INTO "company" ("id", ${column}, "createdAt", "updatedAt")
      SELECT ${crypto.randomUUID()}, ${value}, ${now}, ${now}
      WHERE NOT EXISTS (SELECT 1 FROM "company" WHERE ${column} = ${value})
    `);

    const company = await tx.company.findFirst({
      where: identity,
      orderBy: [{ enrichedAt: { sort: "desc", nulls: "last" } }, { createdAt: "asc" }],
    });

    if (company === null) {
      throw new Error("A company was removed while it was being stored");
    }

    return company;
  }

  public async listByKeys(
    { domains, ids, linkedinUrls }: CompanyKeys,
    tx: CompanyRepositoryParams = this.prisma,
  ): Promise<Company[]> {
    const pages = await Promise.all([
      collectChunked(ids, async (chunk) => tx.company.findMany({ where: { id: { in: chunk } } })),
      collectChunked(domains, async (chunk) =>
        tx.company.findMany({ where: { domain: { in: chunk } } }),
      ),
      collectChunked(linkedinUrls, async (chunk) =>
        tx.company.findMany({ where: { linkedinUrl: { in: chunk } } }),
      ),
    ]);

    return [...new Map(pages.flat().map((company) => [company.id, company])).values()];
  }

  public async saveLookup(
    id: string,
    { domain, enrichedAt, facts, linkedinUrl }: CompanyLookup,
    tx: CompanyRepositoryParams = this.prisma,
  ): Promise<void> {
    if (domain !== null) {
      await tx.$executeRaw(Prisma.sql`
        UPDATE OR IGNORE "company" SET "domain" = ${domain} WHERE "id" = ${id} AND "domain" IS NULL
      `);
    }

    if (linkedinUrl !== null) {
      await tx.company.updateMany({ where: { id, linkedinUrl: null }, data: { linkedinUrl } });
    }

    const sameCompany: Prisma.CompanyWhereInput[] = [
      ...(domain === null ? [] : [{ domain, enrichedAt: null }]),
      ...(linkedinUrl === null ? [] : [{ linkedinUrl, enrichedAt: null }]),
    ];

    await tx.company.updateMany({
      where: { OR: [{ id }, ...sameCompany] },
      data: { ...facts, enrichedAt },
    });
  }
}
