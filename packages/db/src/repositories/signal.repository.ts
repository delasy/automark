import type { SignalSource } from "@huglead/storage-values";
import type { Signal } from "@prisma/client";
import { Prisma } from "@prisma/client";
import { collectChunked, countChunked } from "../d1-columns.js";
import { IdRowSchema, parseRawRows } from "./row-page.js";

export type SignalCreate = Omit<
  Prisma.SignalUncheckedCreateInput,
  "createdAt" | "grades" | "id" | "queries" | "source" | "topLeads"
>;

interface InsertedSignals {
  ids: string[];
  inserted: number;
}

const INSERTED_COLUMNS = 15;

export interface SignalDelegate {
  findMany(args: { where: Prisma.SignalWhereInput }): Promise<Signal[]>;
}

export interface SignalRepositoryParams {
  signal: SignalDelegate;
  $executeRaw(query: Prisma.Sql): Promise<number>;
  $queryRaw<T = unknown>(query: Prisma.Sql): Promise<T>;
}

export class SignalRepository {
  public constructor(private readonly prisma: SignalRepositoryParams) {}

  public async insertMissing(
    source: SignalSource,
    signals: readonly SignalCreate[],
    tx: SignalRepositoryParams = this.prisma,
  ): Promise<InsertedSignals> {
    const now = new Date();
    const inserted = await countChunked(
      signals,
      async (chunk) => {
        const rows = chunk.map(
          (signal) => Prisma.sql`(
            ${crypto.randomUUID()}, ${source}, ${signal.externalId}, ${signal.kind}, ${signal.url},
            ${signal.authorName ?? null}, ${signal.authorHandle ?? null},
            ${signal.authorProfileUrl ?? null}, ${signal.authorHeadline ?? null},
            ${signal.companyName ?? null}, ${signal.companyDomain ?? null}, ${signal.text},
            ${signal.parentUrl ?? null}, ${new Date(signal.postedAt)}, ${now}
          )`,
        );

        return tx.$executeRaw(Prisma.sql`
          INSERT INTO "signal" (
            "id", "source", "externalId", "kind", "url", "authorName", "authorHandle",
            "authorProfileUrl", "authorHeadline", "companyName", "companyDomain", "text",
            "parentUrl", "postedAt", "createdAt"
          )
          VALUES ${Prisma.join(rows)}
          ON CONFLICT DO NOTHING
        `);
      },
      INSERTED_COLUMNS,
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

  public async deleteByAuthorProfileUrl(
    profileUrl: string,
    tx: SignalRepositoryParams = this.prisma,
  ): Promise<number> {
    // D1's change count includes the rows a delete cascades to, so count the signals themselves.
    const deleted = await tx.$queryRaw(Prisma.sql`
      DELETE FROM "signal" WHERE "authorProfileUrl" = ${profileUrl} RETURNING "id"
    `);

    return parseRawRows("deleteByAuthorProfileUrl", IdRowSchema, deleted).length;
  }
}
