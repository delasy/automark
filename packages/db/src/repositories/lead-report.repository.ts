import type { SignalQuerySpec } from "@huglead/storage-values";
import {
  MessageChannelSchema,
  SignalKindSchema,
  SignalSourceSchema,
} from "@huglead/storage-values";
import { Prisma } from "@prisma/client";
import * as z from "zod";
import { parseRawRows } from "./row-page.js";
import { decodeSpec } from "./signal-query.repository.js";

interface LeadReportPeriod {
  foundAfter: Date;
  productId?: string;
  organizationId: string;
}

interface OutcomeReportInput extends LeadReportPeriod {
  searchLimit: number;
}

interface SentMessagesInput extends LeadReportPeriod {
  limit: number;
  replied: boolean;
}

const OutcomeCountsSchema = z.object({
  found: z.number(),
  contacted: z.number(),
  replied: z.number(),
  meetings: z.number(),
  won: z.number(),
  rejected: z.number(),
});
const TotalsSchema = z.tuple([OutcomeCountsSchema]);
const SignalRowSchema = z.object({
  source: SignalSourceSchema,
  kind: SignalKindSchema,
  ...OutcomeCountsSchema.shape,
});
const SearchRowSchema = z.object({
  spec: z.string(),
  source: SignalSourceSchema,
  ...OutcomeCountsSchema.shape,
});
const ChannelRowSchema = z.object({
  channel: MessageChannelSchema.nullable(),
  ...OutcomeCountsSchema.omit({ found: true, rejected: true }).shape,
});
const SentMessageSchema = z.object({
  leadId: z.string(),
  channel: MessageChannelSchema.nullable(),
  text: z.string(),
});

export type LeadOutcomeCounts = z.infer<typeof OutcomeCountsSchema>;
export type SentMessage = z.infer<typeof SentMessageSchema>;

type SearchOutcomes = Omit<z.infer<typeof SearchRowSchema>, "spec"> & { spec: SignalQuerySpec };

export interface OutcomeReport {
  byChannel: Array<z.infer<typeof ChannelRowSchema>>;
  bySearch: SearchOutcomes[];
  bySignal: Array<z.infer<typeof SignalRowSchema>>;
  totals: LeadOutcomeCounts;
}

export interface LeadReportRepositoryParams {
  $queryRaw<T = unknown>(query: Prisma.Sql): Promise<T>;
}

const outcomeCounts = Prisma.sql`
  count(*) AS "found",
  count(*) FILTER (WHERE l."progress" >= 1) AS "contacted",
  count(*) FILTER (WHERE l."progress" >= 2) AS "replied",
  count(*) FILTER (WHERE l."progress" >= 3) AS "meetings",
  count(*) FILTER (WHERE l."progress" >= 4) AS "won",
  count(*) FILTER (WHERE l."status" = 'rejected') AS "rejected"
`;
const bestFirst = Prisma.sql`ORDER BY "replied" DESC, "contacted" DESC, "found" DESC, 1, 2`;

function progressOf(column: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`
    CASE ${column}
      WHEN 'contacted' THEN 1 WHEN 'replied' THEN 2 WHEN 'meeting' THEN 3 WHEN 'won' THEN 4
      ELSE 0
    END
  `;
}

function withFoundLeads({ foundAfter, productId, organizationId }: LeadReportPeriod): Prisma.Sql {
  const ofProduct =
    productId === undefined ? Prisma.empty : Prisma.sql`AND l."productId" = ${productId}`;

  return Prisma.sql`
    WITH "found_lead" AS (
      SELECT l."id", l."productId", l."topSignalId", l."status", l."statusChangedAt",
        l."sentChannel", l."sentText",
        max(
          ${progressOf(Prisma.sql`l."status"`)},
          l."status" = 'rejected' AND l."sentChannel" IS NOT NULL,
          (
            SELECT coalesce(max(${progressOf(Prisma.sql`e."type"`)}), 0)
            FROM "lead_event" e WHERE e."leadId" = l."id"
          )
        ) AS "progress"
      FROM "lead" l
      WHERE l."organizationId" = ${organizationId} AND l."createdAt" >= ${foundAfter} ${ofProduct}
    )
  `;
}

export class LeadReportRepository {
  public constructor(private readonly prisma: LeadReportRepositoryParams) {}

  public async countOutcomes(
    { searchLimit, ...period }: OutcomeReportInput,
    tx: LeadReportRepositoryParams = this.prisma,
  ): Promise<OutcomeReport> {
    const foundLeads = withFoundLeads(period);
    const [totals, signals, searches, channels] = await Promise.all([
      tx.$queryRaw(Prisma.sql`${foundLeads} SELECT ${outcomeCounts} FROM "found_lead" l`),
      tx.$queryRaw(Prisma.sql`
        ${foundLeads}
        SELECT s."source", coalesce(g."kind", s."kind") AS "kind", ${outcomeCounts}
        FROM "found_lead" l
        JOIN "signal" s ON s."id" = l."topSignalId"
        LEFT JOIN "signal_grade" g ON g."productId" = l."productId" AND g."signalId" = s."id"
        GROUP BY 1, 2 ${bestFirst}
      `),
      tx.$queryRaw(Prisma.sql`
        ${foundLeads}
        SELECT q."spec", q."source", ${outcomeCounts}
        FROM "found_lead" l
        JOIN "signal_grade" g ON g."productId" = l."productId" AND g."signalId" = l."topSignalId"
        JOIN "signal_query" q ON q."id" = g."queryId"
        GROUP BY 1, 2 ${bestFirst}
        LIMIT ${searchLimit}
      `),
      tx.$queryRaw(Prisma.sql`
        ${foundLeads}
        SELECT l."sentChannel" AS "channel", ${outcomeCounts}
        FROM "found_lead" l
        WHERE l."progress" >= 1
        GROUP BY 1 ${bestFirst}
      `),
    ]);

    return {
      totals: TotalsSchema.parse(totals)[0],
      bySignal: parseRawRows("countOutcomes by signal", SignalRowSchema, signals),
      bySearch: parseRawRows("countOutcomes by search", SearchRowSchema, searches).map(
        ({ spec, ...row }) => ({ ...row, spec: decodeSpec(JSON.parse(spec)) }),
      ),
      byChannel: parseRawRows("countOutcomes by channel", ChannelRowSchema, channels),
    };
  }

  public async listSentMessages(
    { limit, replied, ...period }: SentMessagesInput,
    tx: LeadReportRepositoryParams = this.prisma,
  ): Promise<SentMessage[]> {
    const progress = replied ? Prisma.sql`l."progress" >= 2` : Prisma.sql`l."progress" = 1`;
    const sent = await tx.$queryRaw(Prisma.sql`
      ${withFoundLeads(period)}
      SELECT l."id" AS "leadId", l."sentChannel" AS "channel", l."sentText" AS "text"
      FROM "found_lead" l
      WHERE ${progress} AND l."sentText" IS NOT NULL
      ORDER BY l."statusChangedAt" DESC, l."id"
      LIMIT ${limit}
    `);

    return parseRawRows("listSentMessages", SentMessageSchema, sent);
  }
}
