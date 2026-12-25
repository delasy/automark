import type { SignalKind } from "@huglead/storage-values";
import type { SignalGrade } from "@prisma/client";
import { Prisma } from "@prisma/client";
import * as z from "zod";
import { collectChunked, countChunked } from "../d1-columns.js";
import { liveSubscriberSql } from "./live-subscriber.js";
import { IdRowSchema, parseRawRows } from "./row-page.js";

export type SignalGradeWithSignal = Prisma.SignalGradeGetPayload<{ include: { signal: true } }>;

export type ScoredGradeWithSignal = SignalGradeWithSignal & { score: number };

export type PendingGrade = Pick<SignalGrade, "id" | "productId" | "signalId">;

export interface SignalGradeResult {
  gradedAt: Date;
  filterReason?: string | null;
  fit?: number;
  intent?: number;
  kind?: SignalKind;
  leadId?: string;
  score?: number;
  whyNow?: string | null;
}

interface ReweighedGrade {
  filterReason: string | null;
  score: number;
}

interface ListFilteredInput {
  filterReason: string;
  limit: number;
  productId: string;
}

interface CreatePendingInput {
  now: Date;
  postedAfter: Date;
  previewEndsAfter: Date;
  productId?: string;
  queryId: string;
  signalIds?: readonly string[];
}

interface ListUnlinkedInput {
  minScore: number;
  productId: string;
  signalIds: readonly string[];
}

interface ListLeadTextsInput {
  firstLines: readonly string[];
  productId: string;
}

interface ListUnqueuedInput {
  limit: number;
  productId?: string;
  queryId: string;
}

const LeadTextRowSchema = z.object({
  leadId: z.string(),
  source: z.string(),
  text: z.string(),
});

export type LeadText = z.infer<typeof LeadTextRowSchema>;

export interface SignalGradeDelegate {
  findMany<T extends Prisma.SignalGradeFindManyArgs>(
    args: Prisma.SelectSubset<T, Prisma.SignalGradeFindManyArgs>,
  ): Promise<Array<Prisma.SignalGradeGetPayload<T>>>;
  updateMany(args: {
    where: Prisma.SignalGradeWhereInput;
    data: Prisma.SignalGradeUncheckedUpdateManyInput;
  }): Promise<{ count: number }>;
}

export interface SignalGradeRepositoryParams {
  signalGrade: SignalGradeDelegate;
  $executeRaw(query: Prisma.Sql): Promise<number>;
  $queryRaw<T = unknown>(query: Prisma.Sql): Promise<T>;
}

function scoreOf(grade: SignalGrade): number {
  return grade.score ?? -1;
}

function hasScore(grade: SignalGradeWithSignal): grade is ScoredGradeWithSignal {
  return grade.score !== null;
}

async function updateByIds(
  ids: readonly string[],
  where: Prisma.SignalGradeWhereInput,
  data: Prisma.SignalGradeUncheckedUpdateManyInput,
  tx: SignalGradeRepositoryParams,
): Promise<void> {
  await countChunked(ids, async (chunk) => {
    const { count } = await tx.signalGrade.updateMany({
      where: { ...where, id: { in: chunk } },
      data,
    });

    return count;
  });
}

export class SignalGradeRepository {
  public constructor(private readonly prisma: SignalGradeRepositoryParams) {}

  public async createPending(
    { now, postedAfter, previewEndsAfter, productId, queryId, signalIds }: CreatePendingInput,
    tx: SignalGradeRepositoryParams = this.prisma,
  ): Promise<number> {
    const ofProduct =
      productId === undefined ? Prisma.empty : Prisma.sql`AND pq."productId" = ${productId}`;
    const insertPending = async (ofSignals: Prisma.Sql): Promise<number> =>
      tx.$executeRaw(Prisma.sql`
        INSERT INTO "signal_grade" (
          "id", "organizationId", "productId", "signalId", "queryId", "createdAt"
        )
        SELECT lower(hex(randomblob(16))), pq."organizationId", pq."productId", s."id", qs."queryId",
          ${now}
        FROM "query_signal" qs
        JOIN "signal" s ON s."id" = qs."signalId"
        JOIN "product_query" pq ON pq."queryId" = qs."queryId"
        WHERE qs."queryId" = ${queryId}
          AND s."postedAt" >= ${postedAfter}
          AND ${liveSubscriberSql(previewEndsAfter)}
          ${ofProduct} ${ofSignals}
        ON CONFLICT DO NOTHING
      `);

    return signalIds === undefined
      ? insertPending(Prisma.empty)
      : countChunked(signalIds, async (chunk) =>
          insertPending(Prisma.sql`AND s."id" IN (${Prisma.join(chunk)})`),
        );
  }

  public async listUnqueued(
    { limit, productId, queryId }: ListUnqueuedInput,
    tx: SignalGradeRepositoryParams = this.prisma,
  ): Promise<PendingGrade[]> {
    return tx.signalGrade.findMany({
      where: { queryId, productId, queuedAt: null, gradedAt: null },
      select: { id: true, productId: true, signalId: true },
      orderBy: [{ productId: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      take: limit,
    });
  }

  public async markQueued(
    ids: readonly string[],
    now: Date,
    tx: SignalGradeRepositoryParams = this.prisma,
  ): Promise<void> {
    await updateByIds(ids, {}, { queuedAt: now }, tx);
  }

  public async release(
    ids: readonly string[],
    tx: SignalGradeRepositoryParams = this.prisma,
  ): Promise<void> {
    await updateByIds(ids, { gradedAt: null }, { queuedAt: null }, tx);
  }

  public async releaseOverdue(
    queuedBefore: Date,
    tx: SignalGradeRepositoryParams = this.prisma,
  ): Promise<void> {
    await tx.signalGrade.updateMany({
      where: { gradedAt: null, queuedAt: { lte: queuedBefore } },
      data: { queuedAt: null },
    });
  }

  public async listUngraded(
    productId: string,
    signalIds: readonly string[],
    tx: SignalGradeRepositoryParams = this.prisma,
  ): Promise<SignalGradeWithSignal[]> {
    return collectChunked(signalIds, async (chunk) =>
      tx.signalGrade.findMany({
        where: { productId, signalId: { in: chunk }, gradedAt: null },
        include: { signal: true },
      }),
    );
  }

  public async complete(
    id: string,
    data: SignalGradeResult,
    tx: SignalGradeRepositoryParams = this.prisma,
  ): Promise<boolean> {
    const { count } = await tx.signalGrade.updateMany({ where: { id, gradedAt: null }, data });
    return count > 0;
  }

  public async reweigh(
    id: string,
    data: ReweighedGrade,
    tx: SignalGradeRepositoryParams = this.prisma,
  ): Promise<void> {
    await tx.signalGrade.updateMany({ where: { id }, data });
  }

  public async listByFilterReason(
    { filterReason, limit, productId }: ListFilteredInput,
    tx: SignalGradeRepositoryParams = this.prisma,
  ): Promise<SignalGradeWithSignal[]> {
    return tx.signalGrade.findMany({
      where: { filterReason, productId },
      include: { signal: true },
      orderBy: { gradedAt: "desc" },
      take: limit,
    });
  }

  public async findQueryId(
    productId: string,
    signalId: string,
    tx: SignalGradeRepositoryParams = this.prisma,
  ): Promise<string | null> {
    const [grade] = await tx.signalGrade.findMany({
      where: { productId, signalId },
      select: { queryId: true },
      take: 1,
    });

    return grade?.queryId ?? null;
  }

  public async listUnlinked(
    { minScore, productId, signalIds }: ListUnlinkedInput,
    tx: SignalGradeRepositoryParams = this.prisma,
  ): Promise<ScoredGradeWithSignal[]> {
    const grades = await collectChunked(signalIds, async (chunk) =>
      tx.signalGrade.findMany({
        where: { productId, signalId: { in: chunk }, score: { gte: minScore }, leadId: null },
        include: { signal: true },
      }),
    );

    return grades.filter(hasScore);
  }

  public async listLeadTexts(
    { firstLines, productId }: ListLeadTextsInput,
    tx: SignalGradeRepositoryParams = this.prisma,
  ): Promise<LeadText[]> {
    return collectChunked(firstLines, async (chunk) =>
      parseRawRows(
        "listLeadTexts",
        LeadTextRowSchema,
        await tx.$queryRaw(Prisma.sql`
          SELECT g."leadId", s."source", s."text"
          FROM "signal_grade" g
          JOIN "signal" s ON s."id" = g."signalId"
          WHERE g."productId" = ${productId}
            AND g."leadId" IS NOT NULL
            AND substr(s."text", 1, instr(s."text" || char(10), char(10)) - 1)
              IN (${Prisma.join(chunk)})
          ORDER BY g."createdAt" ASC
        `),
      ),
    );
  }

  public async linkToLead(
    ids: readonly string[],
    leadId: string,
    tx: SignalGradeRepositoryParams = this.prisma,
  ): Promise<void> {
    await updateByIds(ids, { leadId: null }, { leadId }, tx);
  }

  public async listByLeadIds(
    leadIds: readonly string[],
    tx: SignalGradeRepositoryParams = this.prisma,
  ): Promise<SignalGradeWithSignal[]> {
    const grades = await collectChunked(leadIds, async (chunk) =>
      tx.signalGrade.findMany({
        where: { leadId: { in: chunk } },
        include: { signal: true },
      }),
    );

    return grades.toSorted((left, right) => scoreOf(right) - scoreOf(left));
  }

  public async deleteWithoutLead(
    gradedBefore: Date,
    limit: number,
    tx: SignalGradeRepositoryParams = this.prisma,
  ): Promise<number> {
    const deleted = await tx.$queryRaw(Prisma.sql`
      DELETE FROM "signal_grade" WHERE "id" IN (
        SELECT g."id" FROM "signal_grade" g
        WHERE g."gradedAt" < ${gradedBefore}
          AND +g."leadId" IS NULL
          AND NOT EXISTS (
            SELECT 1 FROM "lead" l
            WHERE l."topSignalId" = g."signalId" AND l."productId" = g."productId"
          )
        ORDER BY g."gradedAt" ASC
        LIMIT ${limit}
      )
      RETURNING "id"
    `);

    return parseRawRows("deleteWithoutLead", IdRowSchema, deleted).length;
  }
}
