import type { LeadMessages, LeadStatus, RejectionCode } from "@huglead/storage-values";
import {
  foundLeadStatuses,
  LeadMessagesSchema,
  LeadStatusSchema,
  MessageMode,
  RejectionCodeSchema,
  SignalKind,
  SignalKindSchema,
} from "@huglead/storage-values";
import type { Lead as LeadRow, Person, Signal } from "@prisma/client";
import { Prisma } from "@prisma/client";
import * as z from "zod";
import { collectChunked, decodeJsonColumn } from "../d1-columns.js";
import { payingOrganization, paysSql } from "./live-subscriber.js";
import { IdRowSchema, parseRawRows } from "./row-page.js";

interface DecodedColumns {
  messages: LeadMessages;
  rejectionCode: RejectionCode | null;
}

export type Lead = Omit<LeadRow, keyof DecodedColumns> & DecodedColumns;

export type LeadWithContext = Lead & { person: Person | null; topSignal: Signal | null };

export type LeadUpsert = Pick<
  Lead,
  "personKey" | "productId" | "organizationId" | "topScore" | "topSignalId"
>;

interface ListPostTextsInput {
  foundSince: Date;
  productId: string;
}

export interface LeadIdentityInput {
  name: string | null;
  productId: string;
  profileUrls: readonly string[];
}

export type LeadUpdate = Omit<Prisma.LeadUncheckedUpdateManyInput, keyof DecodedColumns> &
  Partial<DecodedColumns>;

type LeadOutcomeState = Pick<
  Lead,
  "id" | "rejectionCode" | "rejectionReason" | "sentChannel" | "sentText" | "status"
>;

export interface LeadListInput {
  changedAfter?: Date;
  limit: number;
  skip?: number;
  statuses: readonly LeadStatus[];
  organizationId: string;
}

interface RecentLeadsInput {
  limit: number;
  productId: string;
  statuses: readonly LeadStatus[];
}

interface FirstLeadsInput {
  limit: number;
  productId: string;
}

export type HiddenLead = Pick<Lead, "createdAt" | "id" | "statusChangedAt">;

interface NextLeadsInput {
  afterId: string;
  limit: number;
  productId: string;
  status: LeadStatus;
}

interface LeadMove {
  from: LeadStatus;
  to: LeadStatus;
}

interface UnsentLeadsInput {
  limit: number;
  productId: string;
}

interface WithoutMessageInput {
  limit: number;
  now: Date;
  refusedBefore: Date;
  untouchedSince: Date;
}

interface TakenLeads {
  isDue: Prisma.Sql;
  limit: number;
  now: Date;
  order: Prisma.Sql;
}

export type LeadWithoutMessage = z.infer<typeof WithoutMessageRowSchema>;

export interface LeadWindow {
  createdBefore: Date;
  createdSince: Date;
  statuses: readonly LeadStatus[];
}

interface TopLeadsInput extends LeadWindow {
  limit: number;
  organizationId: string;
}

interface TopLeads {
  count: number;
  leads: LeadWithContext[];
}

interface UpsertedLead {
  lead: Lead;
  created: boolean;
}

const leadContext = { person: true, topSignal: true } satisfies Prisma.LeadInclude;

const unsentLead = {
  id: true,
  channel: true,
  messages: true,
  personKey: true,
  person: {
    select: {
      company: true,
      companyId: true,
      email: true,
      name: true,
      profileUrl: true,
      role: true,
    },
  },
  topSignal: {
    select: {
      authorHandle: true,
      authorHeadline: true,
      authorName: true,
      companyDomain: true,
      companyName: true,
      externalId: true,
      kind: true,
      parentUrl: true,
      source: true,
      url: true,
    },
  },
} satisfies Prisma.LeadSelect;

type UnsentLeadRow = Prisma.LeadGetPayload<{ select: typeof unsentLead }>;

export type UnsentLead = Omit<UnsentLeadRow, "messages"> & Pick<Lead, "messages">;

const StoredRejectionCodeSchema = RejectionCodeSchema.nullable();

const WithoutMessageRowSchema = z.object({
  id: z.string(),
  createdAt: z.coerce.date(),
});

const LeadTextRowSchema = z.object({
  kind: SignalKindSchema,
  leadId: z.string(),
  personKey: z.string(),
  source: z.string(),
  text: z.string(),
});

export type LeadText = z.infer<typeof LeadTextRowSchema>;

const StatusCountRowSchema = z.object({ status: LeadStatusSchema, leads: z.number() });

const usesOwnTemplateSql = Prisma.sql`EXISTS (
  SELECT 1 FROM "product" p
  JOIN "message_template" t ON t."productId" = p."id" AND t."fixedText" IS NOT NULL
  WHERE p."id" = l."productId" AND p."messageMode" = ${MessageMode.template}
)`;

export function leadsInWindow({ createdBefore, createdSince, statuses }: LeadWindow) {
  return {
    createdAt: { gte: createdSince, lt: createdBefore },
    status: { in: [...statuses] },
  } satisfies Prisma.LeadWhereInput;
}

function decodeMessages(value: unknown): LeadMessages {
  return decodeJsonColumn("lead.messages", LeadMessagesSchema, value);
}

function toLead<T extends LeadRow>(row: T): Omit<T, keyof DecodedColumns> & DecodedColumns {
  return {
    ...row,
    messages: decodeMessages(row.messages),
    rejectionCode: decodeJsonColumn(
      "lead.rejectionCode",
      StoredRejectionCodeSchema,
      row.rejectionCode,
    ),
  };
}

function toUpdateData(data: LeadUpdate): Prisma.LeadUncheckedUpdateManyInput {
  const { messages, status } = data;

  return {
    ...data,
    ...(messages === undefined ? {} : { messages: decodeMessages(messages) }),
    ...(status === undefined ? {} : { statusChangedAt: new Date() }),
  };
}

export interface LeadDelegate {
  count(args: { where: Prisma.LeadWhereInput }): Promise<number>;
  findFirst<T extends Prisma.LeadFindFirstArgs>(
    args: Prisma.SelectSubset<T, Prisma.LeadFindFirstArgs>,
  ): Promise<Prisma.LeadGetPayload<T> | null>;
  findMany<T extends Prisma.LeadFindManyArgs>(
    args: Prisma.SelectSubset<T, Prisma.LeadFindManyArgs>,
  ): Promise<Array<Prisma.LeadGetPayload<T>>>;
  findUniqueOrThrow(args: { where: Prisma.LeadWhereUniqueInput }): Promise<LeadRow>;
  update(args: {
    where: { id: string };
    data: Prisma.LeadUncheckedUpdateManyInput;
  }): Promise<LeadRow>;
  updateMany(args: {
    where: Prisma.LeadWhereInput;
    data: Prisma.LeadUncheckedUpdateManyInput;
  }): Promise<{ count: number }>;
}

export interface LeadRepositoryParams {
  lead: LeadDelegate;
  $executeRaw(query: Prisma.Sql): Promise<number>;
  $queryRaw<T = unknown>(query: Prisma.Sql): Promise<T>;
}

export class LeadRepository {
  public constructor(private readonly prisma: LeadRepositoryParams) {}

  public async upsertForPerson(
    { personKey, productId, organizationId, topScore, topSignalId }: LeadUpsert,
    tx: LeadRepositoryParams = this.prisma,
  ): Promise<UpsertedLead> {
    const now = new Date();
    const inserted = await tx.$executeRaw(Prisma.sql`
      INSERT INTO "lead" (
        "id", "organizationId", "productId", "personKey", "topSignalId", "topScore", "status",
        "statusChangedAt", "messages", "createdAt", "updatedAt"
      )
      VALUES (
        ${crypto.randomUUID()}, ${organizationId}, ${productId}, ${personKey}, ${topSignalId},
        ${topScore}, 'new', ${now}, '{}', ${now}, ${now}
      )
      ON CONFLICT DO NOTHING
    `);
    const created = inserted > 0;

    if (!created) {
      const outscored = { productId, personKey, topScore: { lt: topScore } };
      await tx.lead.updateMany({
        where: { ...outscored, status: { in: ["new", "hidden"] } },
        data: { topScore, topSignalId },
      });
      await tx.lead.updateMany({ where: outscored, data: { topScore } });
    }

    const row = await tx.lead.findUniqueOrThrow({
      where: { productId_personKey: { productId, personKey } },
    });

    return { lead: toLead(row), created };
  }

  public async listPostTexts(
    { foundSince, productId }: ListPostTextsInput,
    tx: LeadRepositoryParams = this.prisma,
  ): Promise<LeadText[]> {
    const rows = await tx.$queryRaw(Prisma.sql`
      WITH "found" AS (
        SELECT "id", "topSignalId" FROM "lead"
        WHERE "productId" = ${productId} AND "createdAt" >= ${foundSince}
      ), "post" AS (
        SELECT "id" AS "leadId", "topSignalId" AS "signalId" FROM "found"
        UNION
        SELECT g."leadId", g."signalId"
        FROM "found" f JOIN "signal_grade" g ON g."leadId" = f."id"
      )
      SELECT l."id" AS "leadId", l."personKey", s."kind", s."source", s."text"
      FROM "post" p
      JOIN "lead" l ON l."id" = p."leadId"
      JOIN "signal" s ON s."id" = p."signalId"
      ORDER BY l."createdAt" ASC, l."id" ASC
    `);

    return parseRawRows("listPostTexts", LeadTextRowSchema, rows);
  }

  public async findById(
    id: string,
    tx: LeadRepositoryParams = this.prisma,
  ): Promise<LeadWithContext | null> {
    const row = await tx.lead.findFirst({ where: { id }, include: leadContext });
    return row === null ? null : toLead(row);
  }

  public async findByIdAndOrganizationId(
    id: string,
    organizationId: string,
    tx: LeadRepositoryParams = this.prisma,
  ): Promise<LeadWithContext | null> {
    const row = await tx.lead.findFirst({ where: { id, organizationId }, include: leadContext });
    return row === null ? null : toLead(row);
  }

  public async listOrganizationIds(
    ids: readonly string[],
    tx: LeadRepositoryParams = this.prisma,
  ): Promise<string[]> {
    const rows = await collectChunked(ids, async (chunk) =>
      tx.lead.findMany({ where: { id: { in: chunk } }, select: { organizationId: true } }),
    );

    return [...new Set(rows.map(({ organizationId }) => organizationId))];
  }

  public async list(
    { changedAfter, limit, skip, statuses, organizationId }: LeadListInput,
    tx: LeadRepositoryParams = this.prisma,
  ): Promise<LeadWithContext[]> {
    const rows = await tx.lead.findMany({
      where: {
        organizationId,
        status: { in: [...statuses] },
        statusChangedAt: { gte: changedAfter },
      },
      include: leadContext,
      orderBy: [{ topScore: "desc" }, { createdAt: "desc" }, { id: "asc" }],
      skip,
      take: limit,
    });

    return rows.map(toLead);
  }

  public async listTopOfPayingOrganization(
    { limit, organizationId, ...window }: TopLeadsInput,
    tx: LeadRepositoryParams = this.prisma,
  ): Promise<TopLeads> {
    const where = { ...leadsInWindow(window), organization: payingOrganization, organizationId };
    const count = await tx.lead.count({ where });
    const rows = await tx.lead.findMany({
      where,
      include: leadContext,
      orderBy: [{ topScore: "desc" }, { createdAt: "desc" }],
      take: limit,
    });

    return { count, leads: rows.map(toLead) };
  }

  public async listRecentByStatus(
    { limit, productId, statuses }: RecentLeadsInput,
    tx: LeadRepositoryParams = this.prisma,
  ): Promise<LeadWithContext[]> {
    const rows = await tx.lead.findMany({
      where: { productId, status: { in: [...statuses] } },
      include: leadContext,
      orderBy: { statusChangedAt: "desc" },
      take: limit,
    });

    return rows.map(toLead);
  }

  public async listIdsByStatus(
    productId: string,
    statuses: readonly LeadStatus[],
    tx: LeadRepositoryParams = this.prisma,
  ): Promise<string[]> {
    const rows = await tx.lead.findMany({
      where: { productId, status: { in: [...statuses] } },
      select: { id: true },
    });

    return rows.map(({ id }) => id);
  }

  public async listByIdentity(
    { name, productId, profileUrls }: LeadIdentityInput,
    tx: LeadRepositoryParams = this.prisma,
  ): Promise<LeadWithContext[]> {
    const rows = await collectChunked(
      profileUrls,
      async (chunk) =>
        tx.lead.findMany({
          where: {
            productId,
            OR: [
              { personKey: { in: chunk } },
              { person: { profileUrl: { in: chunk } } },
              ...(name === null ? [] : [{ person: { name } }, { topSignal: { authorName: name } }]),
            ],
          },
          include: leadContext,
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        }),
      2,
    );

    return rows.map(toLead);
  }

  public async listUnsent(
    { limit, productId }: UnsentLeadsInput,
    tx: LeadRepositoryParams = this.prisma,
  ): Promise<UnsentLead[]> {
    const rows = await tx.lead.findMany({
      where: { productId, status: "ready" },
      select: unsentLead,
      orderBy: [{ topScore: "desc" }, { createdAt: "desc" }, { id: "asc" }],
      take: limit,
    });

    return rows.map((row) => ({ ...row, messages: decodeMessages(row.messages) }));
  }

  public async listFirstFound(
    { limit, productId }: FirstLeadsInput,
    tx: LeadRepositoryParams = this.prisma,
  ): Promise<LeadWithContext[]> {
    const rows = await tx.lead.findMany({
      where: { productId, status: { not: "hidden" } },
      include: leadContext,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: limit,
    });

    return rows.map(toLead);
  }

  public async listHidden(
    productId: string,
    tx: LeadRepositoryParams = this.prisma,
  ): Promise<HiddenLead[]> {
    return tx.lead.findMany({
      where: { productId, status: "hidden" },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { createdAt: true, id: true, statusChangedAt: true },
    });
  }

  public async listNextByStatus(
    { afterId, limit, productId, status }: NextLeadsInput,
    tx: LeadRepositoryParams = this.prisma,
  ): Promise<LeadWithContext[]> {
    const rows = await tx.lead.findMany({
      where: { id: { gt: afterId }, productId, status },
      include: leadContext,
      orderBy: { id: "asc" },
      take: limit,
    });

    return rows.map(toLead);
  }

  public async countByStatus(
    organizationId: string,
    tx: LeadRepositoryParams = this.prisma,
  ): Promise<Record<LeadStatus, number>> {
    const counts: Record<LeadStatus, number> = {
      new: 0,
      ready: 0,
      contacted: 0,
      replied: 0,
      meeting: 0,
      won: 0,
      rejected: 0,
      hidden: 0,
    };
    const counted = await tx.$queryRaw(Prisma.sql`
      SELECT "status", count(*) AS "leads"
      FROM "lead"
      WHERE "organizationId" = ${organizationId}
      GROUP BY "status"
    `);

    for (const { status, leads } of parseRawRows("countByStatus", StatusCountRowSchema, counted)) {
      counts[status] = leads;
    }

    return counts;
  }

  public async countWithoutEngagement(
    productId: string,
    tx: LeadRepositoryParams = this.prisma,
  ): Promise<number> {
    return tx.lead.count({
      where: {
        productId,
        status: { in: [...foundLeadStatuses] },
        NOT: { topSignal: { kind: { in: [SignalKind.engaging, SignalKind.engaging_own] } } },
      },
    });
  }

  public async update(
    id: string,
    data: LeadUpdate,
    tx: LeadRepositoryParams = this.prisma,
  ): Promise<Lead> {
    return toLead(await tx.lead.update({ where: { id }, data: toUpdateData(data) }));
  }

  public async updateIfStatus(
    id: string,
    statuses: readonly LeadStatus[],
    data: LeadUpdate,
    tx: LeadRepositoryParams = this.prisma,
  ): Promise<boolean> {
    const { count } = await tx.lead.updateMany({
      where: { id, status: { in: [...statuses] } },
      data: toUpdateData(data),
    });

    return count > 0;
  }

  public async moveStatus(
    ids: readonly string[],
    { from, to }: LeadMove,
    tx: LeadRepositoryParams = this.prisma,
  ): Promise<string[]> {
    const now = new Date();
    const moved = await collectChunked(ids, async (chunk) => {
      const rows = await tx.$queryRaw(Prisma.sql`
        UPDATE "lead" SET "status" = ${to}, "statusChangedAt" = ${now}, "updatedAt" = ${now}
        WHERE "status" = ${from} AND "id" IN (${Prisma.join(chunk)})
        RETURNING "id"
      `);

      return parseRawRows("moveStatus", IdRowSchema, rows);
    });

    return moved.map(({ id }) => id);
  }

  public async takeWithoutMessage(
    { limit, now, refusedBefore, untouchedSince }: WithoutMessageInput,
    tx: LeadRepositoryParams = this.prisma,
  ): Promise<LeadWithoutMessage[]> {
    const isDue = Prisma.sql`(
      l."updatedAt" <= ${refusedBefore} OR (
        l."updatedAt" <= ${untouchedSince}
        AND unixepoch(${now}) - unixepoch(l."updatedAt")
          >= unixepoch(l."updatedAt") - unixepoch(l."statusChangedAt")
      )
    )`;

    return this.takeUnwritten({ isDue, limit, now, order: Prisma.sql`l."topScore" DESC` }, tx);
  }

  public async takeLongestWithoutTry(
    { now, untouchedSince }: Pick<WithoutMessageInput, "now" | "untouchedSince">,
    tx: LeadRepositoryParams = this.prisma,
  ): Promise<LeadWithoutMessage | null> {
    const isDue = Prisma.sql`l."updatedAt" <= ${untouchedSince}`;
    const order = Prisma.sql`l."updatedAt"`;
    const [lead = null] = await this.takeUnwritten({ isDue, limit: 1, now, order }, tx);

    return lead;
  }

  private async takeUnwritten(
    { isDue, limit, now, order }: TakenLeads,
    tx: LeadRepositoryParams,
  ): Promise<LeadWithoutMessage[]> {
    const taken = await tx.$queryRaw(Prisma.sql`
      UPDATE "lead"
      SET "status" = 'new', "updatedAt" = ${now},
        "statusChangedAt" = CASE "status" WHEN 'new' THEN "statusChangedAt" ELSE ${now} END
      WHERE "id" IN (
        SELECT l."id" FROM "lead" l
        JOIN "organization" o ON o."id" = l."organizationId" AND o."deletedAt" IS NULL
        WHERE l."status" IN ('new', 'ready') AND l."messages" = '{}' AND ${paysSql}
          AND NOT (l."status" = 'ready' AND ${usesOwnTemplateSql})
          AND ${isDue}
        ORDER BY ${order}, l."id"
        LIMIT ${limit}
      )
      RETURNING "id", "createdAt"
    `);

    return parseRawRows("takeWithoutMessage", WithoutMessageRowSchema, taken);
  }

  public async updateIfOutcomeUnchanged(
    { id, rejectionCode, rejectionReason, sentChannel, sentText, status }: LeadOutcomeState,
    data: LeadUpdate,
    tx: LeadRepositoryParams = this.prisma,
  ): Promise<boolean> {
    const { count } = await tx.lead.updateMany({
      where: { id, rejectionCode, rejectionReason, sentChannel, sentText, status },
      data: toUpdateData(data),
    });

    return count > 0;
  }

  public async saveReadyMessages(
    id: string,
    messages: LeadMessages,
    tx: LeadRepositoryParams = this.prisma,
  ): Promise<void> {
    const now = new Date();

    for (const [channel, message] of Object.entries(decodeMessages(messages))) {
      await tx.$executeRaw(Prisma.sql`
        UPDATE "lead"
        SET "messages" = json_set("messages", ${`$.${channel}`}, json(${JSON.stringify(message)})),
          "updatedAt" = ${now}
        WHERE "id" = ${id} AND "status" = 'ready'
          AND coalesce(json_extract("messages", ${`$.${channel}.templateVersion`}), 0)
            < ${message.templateVersion}
      `);
    }
  }

  public async countByProfileUrl(
    profileUrl: string,
    otherKeys: readonly string[] = [],
    tx: LeadRepositoryParams = this.prisma,
  ): Promise<number> {
    return tx.lead.count({
      where: {
        OR: [{ personKey: { in: [profileUrl, ...otherKeys] } }, { person: { profileUrl } }],
      },
    });
  }

  public async deleteByProfileUrl(
    profileUrl: string,
    otherKeys: readonly string[] = [],
    tx: LeadRepositoryParams = this.prisma,
  ): Promise<number> {
    const deleted = await tx.$queryRaw(Prisma.sql`
      DELETE FROM "lead"
      WHERE "personKey" IN (${Prisma.join([profileUrl, ...otherKeys])})
        OR "personId" IN (SELECT "id" FROM "person" WHERE "profileUrl" = ${profileUrl})
      RETURNING "id"
    `);

    return parseRawRows("deleteByProfileUrl", IdRowSchema, deleted).length;
  }
}
