import type { Person } from "@prisma/client";
import { Prisma } from "@prisma/client";
import * as z from "zod";
import { isSameName, sameNamePattern } from "./name-match.js";
import { IdRowSchema, parseRawRows } from "./row-page.js";

export type PersonData = Pick<
  Person,
  "company" | "email" | "enrichedAt" | "location" | "name" | "role"
>;

const NamedProfileRowSchema = z.object({ name: z.string(), profileUrl: z.string() });

export interface PersonDelegate {
  findUnique(args: { where: { profileUrl: string } }): Promise<Person | null>;
  upsert(args: {
    where: { profileUrl: string };
    create: Prisma.PersonCreateManyInput;
    update: Prisma.PersonUncheckedUpdateManyInput;
  }): Promise<Person>;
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

  public async deleteByProfileUrl(
    profileUrl: string,
    tx: PersonRepositoryParams = this.prisma,
  ): Promise<number> {
    const deleted = await tx.$queryRaw(Prisma.sql`
      DELETE FROM "person" WHERE "profileUrl" = ${profileUrl} RETURNING "id"
    `);

    return parseRawRows("deleteByProfileUrl", IdRowSchema, deleted).length;
  }
}
