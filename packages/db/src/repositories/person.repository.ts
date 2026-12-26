import type { Person } from "@prisma/client";
import { Prisma } from "@prisma/client";
import * as z from "zod";
import { collectChunked } from "../d1-columns.js";
import { isSameName, sameNamePattern } from "./name-match.js";
import { IdRowSchema, parseRawRows } from "./row-page.js";

export type PersonData = Pick<
  Person,
  "company" | "email" | "enrichedAt" | "location" | "name" | "role"
> &
  Partial<Pick<Person, "companyId">>;

const ProfileUrlRowSchema = z.object({ profileUrl: z.string() });
const NamedProfileRowSchema = ProfileUrlRowSchema.extend({ name: z.string() });

export interface PersonDelegate {
  findMany(args: { where: { profileUrl: { in: string[] } } }): Promise<Person[]>;
  findUnique(args: { where: { profileUrl: string } }): Promise<Person | null>;
  upsert(args: {
    where: { profileUrl: string };
    create: Prisma.PersonCreateManyInput;
    update: Prisma.PersonUncheckedUpdateManyInput;
  }): Promise<Person>;
  updateMany(args: {
    where: { profileUrl: string; companyId: null };
    data: { companyId: string };
  }): Promise<Prisma.BatchPayload>;
}

export interface PersonRepositoryParams {
  person: PersonDelegate;
  $queryRaw<T = unknown>(query: Prisma.Sql): Promise<T>;
}

export class PersonRepository {
  public constructor(private readonly prisma: PersonRepositoryParams) {}

  public async findByProfileUrl(
    profileUrl: string,
    tx: PersonRepositoryParams = this.prisma,
  ): Promise<Person | null> {
    return tx.person.findUnique({ where: { profileUrl } });
  }

  public async listByProfileUrls(
    profileUrls: readonly string[],
    tx: PersonRepositoryParams = this.prisma,
  ): Promise<Person[]> {
    return collectChunked([...new Set(profileUrls)], async (chunk) =>
      tx.person.findMany({ where: { profileUrl: { in: chunk } } }),
    );
  }

  public async upsert(
    profileUrl: string,
    data: PersonData,
    tx: PersonRepositoryParams = this.prisma,
  ): Promise<Person> {
    return tx.person.upsert({
      where: { profileUrl },
      create: { ...data, profileUrl },
      update: data,
    });
  }

  public async createIfMissing(
    profileUrl: string,
    data: PersonData,
    tx: PersonRepositoryParams = this.prisma,
  ): Promise<Person> {
    return tx.person.upsert({
      where: { profileUrl },
      create: { ...data, profileUrl },
      update: { profileUrl },
    });
  }

  public async linkCompanyIfNone(
    profileUrl: string,
    companyId: string,
    tx: PersonRepositoryParams = this.prisma,
  ): Promise<void> {
    await tx.person.updateMany({ where: { profileUrl, companyId: null }, data: { companyId } });
  }

  public async listProfileUrlsByName(
    name: string,
    tx: PersonRepositoryParams = this.prisma,
  ): Promise<string[]> {
    const rows = await tx.$queryRaw(Prisma.sql`
      SELECT "name", "profileUrl" FROM "person" WHERE "name" LIKE ${sameNamePattern(name)}
    `);

    return parseRawRows("listProfileUrlsByName", NamedProfileRowSchema, rows)
      .filter((row) => isSameName(row.name, name))
      .map(({ profileUrl }) => profileUrl);
  }

  public async listStoredProfileUrls(
    after: string,
    limit: number,
    tx: PersonRepositoryParams = this.prisma,
  ): Promise<string[]> {
    const rows = await tx.$queryRaw(Prisma.sql`
      SELECT "profileUrl" FROM "person" WHERE "profileUrl" > ${after}
      UNION
      SELECT "personKey" FROM "lead"
      WHERE "personKey" > ${after} AND "personKey" GLOB 'https://*'
      UNION
      SELECT "authorProfileUrl" FROM "signal" WHERE "authorProfileUrl" > ${after}
      UNION
      SELECT "authorMemberUrl" FROM "signal" WHERE "authorMemberUrl" > ${after}
      ORDER BY 1
      LIMIT ${limit}
    `);

    return parseRawRows("listStoredProfileUrls", ProfileUrlRowSchema, rows).map(
      ({ profileUrl }) => profileUrl,
    );
  }

  public async deleteByProfileUrl(
    profileUrl: string,
    tx: PersonRepositoryParams = this.prisma,
  ): Promise<number> {
    const deleted = await tx.$queryRaw(Prisma.sql`
      DELETE FROM "person" WHERE "profileUrl" = ${profileUrl} RETURNING "id"
    `);

    return parseRawRows("deleteByProfileUrl", IdRowSchema, deleted).length;
  }

  public async deleteWithoutLead(
    updatedBefore: Date,
    limit: number,
    tx: PersonRepositoryParams = this.prisma,
  ): Promise<number> {
    const deleted = await tx.$queryRaw(Prisma.sql`
      DELETE FROM "person" WHERE "id" IN (
        SELECT p."id" FROM "person" p
        WHERE p."updatedAt" < ${updatedBefore}
          AND NOT EXISTS (SELECT 1 FROM "lead" l WHERE l."personId" = p."id")
          AND NOT EXISTS (SELECT 1 FROM "lead" l WHERE l."personKey" = p."profileUrl")
        ORDER BY p."updatedAt" ASC
        LIMIT ${limit}
      )
      RETURNING "id"
    `);

    return parseRawRows("deleteWithoutLead", IdRowSchema, deleted).length;
  }
}
