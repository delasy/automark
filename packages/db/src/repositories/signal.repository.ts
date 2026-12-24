import { type SignalSource, SignalSourceSchema } from "@huglead/storage-values";
import type { Signal } from "@prisma/client";
import { Prisma } from "@prisma/client";
import * as z from "zod";
import { collectChunked, countChunked } from "../d1-columns.js";
import { isSameName, sameNamePattern } from "./name-match.js";
import { IdRowSchema, parseRawRows } from "./row-page.js";

export type SignalCreate = Omit<
  Prisma.SignalUncheckedCreateInput,
  "createdAt" | "grades" | "id" | "queries" | "source" | "topLeads"
>;

interface InsertedSignals {
  ids: string[];
  inserted: number;
}

export type SignalAuthor = Pick<
  Signal,
  "authorHandle" | "authorName" | "authorProfileUrl" | "source"
>;

const AuthorRowSchema = z.object({
  authorHandle: z.string().nullable(),
  authorName: z.string().nullable(),
  authorProfileUrl: z.string().nullable(),
  source: SignalSourceSchema,
});

const ProfileUrlRowSchema = z.object({ profileUrl: z.string() });

const HandleAuthorRowSchema = AuthorRowSchema.extend({ id: z.string(), authorHandle: z.string() });

export type HandleAuthor = z.infer<typeof HandleAuthorRowSchema>;

const authorColumns = Prisma.sql`"authorHandle", "authorName", "authorProfileUrl", "source"`;

export interface SignalDelegate {
  findMany(args: { where: Prisma.SignalWhereInput }): Promise<Signal[]>;
  updateMany(args: {
    where: Prisma.SignalWhereInput;
    data: Prisma.SignalUncheckedUpdateManyInput;
  }): Promise<{ count: number }>;
}

export interface SignalRepositoryParams {
  signal: SignalDelegate;
  $executeRaw(query: Prisma.Sql): Promise<number>;
  $queryRaw<T = unknown>(query: Prisma.Sql): Promise<T>;
}

// Dates are compared as text, so this must be the form Prisma's D1 adapter stores.
function toD1Date(date: Date): string {
  return date.toISOString().replace("Z", "+00:00");
}

function toInsertedRow({ postedAt, ...signal }: SignalCreate) {
  return { ...signal, id: crypto.randomUUID(), postedAt: toD1Date(new Date(postedAt)) };
}

export class SignalRepository {
  public constructor(private readonly prisma: SignalRepositoryParams) {}

  public async insertMissing(
    source: SignalSource,
    signals: readonly SignalCreate[],
    tx: SignalRepositoryParams = this.prisma,
  ): Promise<InsertedSignals> {
    const now = new Date();
    const inserted = await countChunked(signals, async (chunk) =>
      // SQLite reads ON CONFLICT after SELECT ... FROM as a join, unless there is a WHERE.
      tx.$executeRaw(Prisma.sql`
        INSERT INTO "signal" (
          "id", "source", "externalId", "kind", "url", "authorName", "authorHandle",
          "authorProfileUrl", "authorMemberUrl", "authorHeadline", "companyName",
          "companyDomain", "text", "parentUrl", "postedAt", "createdAt"
        )
        SELECT
          s."value"->>'id', ${source}, s."value"->>'externalId', s."value"->>'kind',
          s."value"->>'url', s."value"->>'authorName', s."value"->>'authorHandle',
          s."value"->>'authorProfileUrl', s."value"->>'authorMemberUrl',
          s."value"->>'authorHeadline', s."value"->>'companyName', s."value"->>'companyDomain',
          s."value"->>'text', s."value"->>'parentUrl', s."value"->>'postedAt', ${now}
        FROM json_each(${JSON.stringify(chunk.map(toInsertedRow))}) s
        WHERE true
        ON CONFLICT DO NOTHING
      `),
    );
    const externalIds = [...new Set(signals.map((signal) => signal.externalId))];
    const stored = await collectChunked(externalIds, async (chunk) =>
      tx.signal.findMany({ where: { source, externalId: { in: chunk } } }),
    );

    return { ids: stored.map(({ id }) => id), inserted };
  }

  public async linkToQuery(
    queryId: string,
    signalIds: readonly string[],
    now: Date,
    tx: SignalRepositoryParams = this.prisma,
  ): Promise<void> {
    await countChunked(signalIds, async (chunk) =>
      tx.$executeRaw(Prisma.sql`
        INSERT INTO "query_signal" ("id", "queryId", "signalId", "createdAt")
        SELECT lower(hex(randomblob(16))), ${queryId}, s."id", ${now}
        FROM "signal" s
        WHERE s."id" IN (${Prisma.join(chunk)})
        ON CONFLICT DO NOTHING
      `),
    );
  }

  public async findByIds(
    ids: readonly string[],
    tx: SignalRepositoryParams = this.prisma,
  ): Promise<Signal[]> {
    return collectChunked(ids, async (chunk) =>
      tx.signal.findMany({ where: { id: { in: chunk } } }),
    );
  }

  public async nameCompany(
    id: string,
    company: Pick<Signal, "companyDomain" | "companyName">,
    tx: SignalRepositoryParams = this.prisma,
  ): Promise<void> {
    await tx.signal.updateMany({ where: { id, companyDomain: null }, data: company });
  }

  public async deleteWithoutLead(
    storedBefore: Date,
    limit: number,
    tx: SignalRepositoryParams = this.prisma,
  ): Promise<number> {
    const deleted = await tx.$queryRaw(Prisma.sql`
      DELETE FROM "signal" WHERE "id" IN (
        SELECT s."id" FROM "signal" s
        WHERE s."createdAt" < ${storedBefore}
          AND NOT EXISTS (SELECT 1 FROM "lead" l WHERE l."topSignalId" = s."id")
          AND NOT EXISTS (
            SELECT 1 FROM "signal_grade" g WHERE g."signalId" = s."id" AND g."leadId" IS NOT NULL
          )
        ORDER BY s."createdAt" ASC
        LIMIT ${limit}
      )
      RETURNING "id"
    `);

    return parseRawRows("deleteWithoutLead", IdRowSchema, deleted).length;
  }

  public async listAuthorsByProfileUrl(
    profileUrl: string,
    tx: SignalRepositoryParams = this.prisma,
  ): Promise<SignalAuthor[]> {
    const rows = await tx.$queryRaw(Prisma.sql`
      SELECT ${authorColumns} FROM "signal" WHERE "authorProfileUrl" = ${profileUrl}
    `);

    return parseRawRows("listAuthorsByProfileUrl", AuthorRowSchema, rows);
  }

  public async listConnectedProfileUrls(
    profileUrl: string,
    tx: SignalRepositoryParams = this.prisma,
  ): Promise<string[]> {
    const rows = await tx.$queryRaw(Prisma.sql`
      WITH RECURSIVE "connected" ("profileUrl") AS (
        SELECT ${profileUrl}
        UNION
        SELECT CASE s."authorProfileUrl"
          WHEN c."profileUrl" THEN s."authorMemberUrl"
          ELSE s."authorProfileUrl"
        END
        FROM "connected" c
        JOIN "signal" s
          ON s."authorProfileUrl" = c."profileUrl" OR s."authorMemberUrl" = c."profileUrl"
        WHERE s."authorProfileUrl" IS NOT NULL AND s."authorMemberUrl" IS NOT NULL
      )
      SELECT "profileUrl" FROM "connected"
    `);

    return parseRawRows("listConnectedProfileUrls", ProfileUrlRowSchema, rows).map(
      (row) => row.profileUrl,
    );
  }

  public async listAuthorsWithoutLink(
    source: SignalSource,
    tx: SignalRepositoryParams = this.prisma,
  ): Promise<HandleAuthor[]> {
    const rows = await tx.$queryRaw(Prisma.sql`
      SELECT "id", ${authorColumns} FROM "signal"
      WHERE "authorProfileUrl" IS NULL AND "authorHandle" IS NOT NULL AND "source" = ${source}
    `);

    return parseRawRows("listAuthorsWithoutLink", HandleAuthorRowSchema, rows);
  }

  public async listAuthorsByName(
    name: string,
    tx: SignalRepositoryParams = this.prisma,
  ): Promise<SignalAuthor[]> {
    const rows = await tx.$queryRaw(Prisma.sql`
      SELECT DISTINCT ${authorColumns} FROM "signal"
      WHERE "authorName" LIKE ${sameNamePattern(name)}
    `);

    return parseRawRows("listAuthorsByName", AuthorRowSchema, rows).filter(
      ({ authorName }) => authorName !== null && isSameName(authorName, name),
    );
  }

  public async deleteByAuthorProfileUrls(
    profileUrls: readonly string[],
    tx: SignalRepositoryParams = this.prisma,
  ): Promise<number> {
    if (profileUrls.length === 0) {
      return 0;
    }

    const authors = Prisma.sql`SELECT "value" FROM json_each(${JSON.stringify(profileUrls)})`;
    const deleted = await tx.$queryRaw(Prisma.sql`
      DELETE FROM "signal"
      WHERE "authorProfileUrl" IN (${authors}) OR "authorMemberUrl" IN (${authors})
      RETURNING "id"
    `);

    return parseRawRows("deleteByAuthorProfileUrls", IdRowSchema, deleted).length;
  }

  public async deleteByIds(
    ids: readonly string[],
    tx: SignalRepositoryParams = this.prisma,
  ): Promise<number> {
    const deleted = await collectChunked(ids, async (chunk) =>
      parseRawRows(
        "deleteByIds",
        IdRowSchema,
        await tx.$queryRaw(Prisma.sql`
          DELETE FROM "signal" WHERE "id" IN (${Prisma.join(chunk)}) RETURNING "id"
        `),
      ),
    );

    return deleted.length;
  }
}
