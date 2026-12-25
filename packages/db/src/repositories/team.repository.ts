import type { BillingInterval, TeamPlan } from "@huglead/storage-values";
import {
  BillingIntervalSchema,
  TeamPlanKeySchema,
  TeamPlanStatusSchema,
  TeamRoleSchema,
} from "@huglead/storage-values";
import type { Team as TeamRow } from "@prisma/client";
import { Prisma } from "@prisma/client";
import * as z from "zod";
import { collectChunked, D1DateSchema } from "../d1-columns.js";
import { leadsInWindow, type LeadWindow } from "./lead.repository.js";
import { payingTeam } from "./live-subscriber.js";
import { parseRawRows } from "./row-page.js";

export type Team = TeamRow;

export type TeamCreate = Prisma.TeamCreateManyInput;

export type TeamUpdate = Prisma.TeamUpdateManyMutationInput;

export type TeamWithViewerRole = Prisma.TeamGetPayload<{
  include: { members: { select: { role: true } } };
}>;

export const teamAccessSelect = {
  id: true,
  subscription: { select: { plan: true, status: true } },
} satisfies Prisma.TeamSelect;

export type TeamAccessProjection = Prisma.TeamGetPayload<{ select: typeof teamAccessSelect }>;

const TeamAccessColumnsSchema = z.object({
  subscriptionPlan: TeamPlanKeySchema.nullable(),
  subscriptionStatus: TeamPlanStatusSchema.nullable(),
});

type TeamAccessColumns = z.infer<typeof TeamAccessColumnsSchema>;

function toSubscriptionAccess({
  subscriptionPlan,
  subscriptionStatus,
}: TeamAccessColumns): TeamAccessProjection["subscription"] {
  return subscriptionPlan === null || subscriptionStatus === null
    ? null
    : { plan: subscriptionPlan, status: subscriptionStatus };
}

export interface TeamMembershipAccess {
  team: TeamWithViewerRole;
  access: TeamAccessProjection;
}

const TeamColumnsSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  onboardingPlan: TeamPlanKeySchema.nullable(),
  onboardingBillingInterval: BillingIntervalSchema.nullable(),
  logoKey: z.string().nullable(),
  previewUsedAt: D1DateSchema.nullable(),
  createdAt: D1DateSchema,
  updatedAt: D1DateSchema,
  deletedAt: D1DateSchema.nullable(),
});

const teamColumns = Prisma.sql`
  t."id", t."name", t."slug", t."onboardingPlan", t."onboardingBillingInterval",
  t."logoKey", t."previewUsedAt", t."createdAt", t."updatedAt", t."deletedAt"
`;

const TeamMembershipAccessRowsSchema = z.array(
  TeamColumnsSchema.extend({
    memberRole: TeamRoleSchema,
    ...TeamAccessColumnsSchema.shape,
  }),
);

type TeamMembershipAccessRow = z.infer<typeof TeamMembershipAccessRowsSchema>[number];

function toTeamMembershipAccess(row: TeamMembershipAccessRow): TeamMembershipAccess {
  const { memberRole, subscriptionPlan, subscriptionStatus, ...team } = row;

  return {
    team: { ...team, members: [{ role: memberRole }] },
    access: {
      id: team.id,
      subscription: toSubscriptionAccess({ subscriptionPlan, subscriptionStatus }),
    },
  };
}

const teamCapAccessSelect = {
  id: true,
  subscription: {
    select: { plan: true, status: true, pendingPlan: true, pendingEffectiveAt: true },
  },
} satisfies Prisma.TeamSelect;

export type TeamCapAccessProjection = Prisma.TeamGetPayload<{
  select: typeof teamCapAccessSelect;
}>;

export type TeamWithViewerAccess = Prisma.TeamGetPayload<{
  include: {
    members: { select: { role: true } };
    subscription: { select: { plan: true; status: true } };
  };
}>;

export interface TeamsWithViewerAccess {
  lastTeamId: string | null;
  teams: TeamWithViewerAccess[];
}

const TeamWithViewerAccessRowSchema = TeamColumnsSchema.extend({
  memberRole: TeamRoleSchema,
  ...TeamAccessColumnsSchema.shape,
  viewerLastTeamId: z.string().nullable(),
});

type TeamWithViewerAccessRow = z.infer<typeof TeamWithViewerAccessRowSchema>;

function toTeamWithViewerAccess(row: TeamWithViewerAccessRow): TeamWithViewerAccess {
  const {
    memberRole,
    subscriptionPlan,
    subscriptionStatus,
    viewerLastTeamId: _viewerLastTeamId,
    ...team
  } = row;

  return {
    ...team,
    members: [{ role: memberRole }],
    subscription: toSubscriptionAccess({ subscriptionPlan, subscriptionStatus }),
  };
}

export interface TeamDelegate {
  count(args: { where: { slug: string; deletedAt: null; id?: { not: string } } }): Promise<number>;
  create(args: {
    data: Prisma.TeamCreateInput | Prisma.TeamUncheckedCreateInput;
  }): Promise<TeamRow>;
  findFirst<T extends Prisma.TeamFindFirstArgs>(
    args: Prisma.SelectSubset<T, Prisma.TeamFindFirstArgs>,
  ): Promise<Prisma.TeamGetPayload<T> | null>;
  findMany<T extends Prisma.TeamFindManyArgs>(
    args?: Prisma.SelectSubset<T, Prisma.TeamFindManyArgs>,
  ): Promise<Array<Prisma.TeamGetPayload<T>>>;
  update(args: { where: { id: string }; data: Prisma.TeamUpdateInput }): Promise<TeamRow>;
  updateMany(args: {
    where: Prisma.TeamWhereInput;
    data: Prisma.TeamUpdateManyMutationInput | Prisma.TeamUncheckedUpdateManyInput;
  }): Promise<{ count: number }>;
}

export interface TeamRepositoryParams {
  team: TeamDelegate;
  $executeRaw(query: Prisma.Sql): Promise<number>;
  $queryRaw<T = unknown>(query: Prisma.Sql): Promise<T>;
}

export class TeamRepository {
  public constructor(private readonly prisma: TeamRepositoryParams) {}

  public async create(data: TeamCreate, tx: TeamRepositoryParams = this.prisma): Promise<Team> {
    return tx.team.create({ data });
  }

  public async createForOwnerWithinLimit(
    data: TeamCreate & { id: string },
    userId: string,
    limit: number,
    tx: TeamRepositoryParams = this.prisma,
  ): Promise<Team | null> {
    const inserted = await tx.$executeRaw(Prisma.sql`
      INSERT INTO "team" ("id", "name", "slug", "createdByUserId", "createdAt", "updatedAt")
      SELECT ${data.id}, ${data.name}, ${data.slug}, ${userId}, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
      WHERE (
        SELECT count(*) FROM "team_member" membership
        JOIN "team" existing ON existing."id" = membership."teamId"
        WHERE membership."userId" = ${userId} AND existing."deletedAt" IS NULL
      ) < ${limit}
      ON CONFLICT DO NOTHING
    `);

    return inserted === 0 ? null : this.findById(data.id, tx);
  }

  public async findById(id: string, tx: TeamRepositoryParams = this.prisma): Promise<Team | null> {
    const row = await tx.team.findFirst({ where: { id, deletedAt: null } });
    return row;
  }

  public async findCapAccessById(
    id: string,
    tx: TeamRepositoryParams = this.prisma,
  ): Promise<TeamCapAccessProjection | null> {
    const row = await tx.team.findFirst({
      where: { id, deletedAt: null },
      select: teamCapAccessSelect,
    });

    return row;
  }

  public async findMembershipAccess(
    teamId: string,
    userId: string,
    tx: TeamRepositoryParams = this.prisma,
  ): Promise<TeamMembershipAccess | null> {
    const rows = await tx.$queryRaw<unknown>(Prisma.sql`
      SELECT ${teamColumns},
        m."role" AS "memberRole",
        s."plan" AS "subscriptionPlan", s."status" AS "subscriptionStatus"
      FROM "team" t
      JOIN "team_member" m ON m."teamId" = t."id" AND m."userId" = ${userId}
      LEFT JOIN "team_subscription" s ON s."teamId" = t."id"
      WHERE t."id" = ${teamId} AND t."deletedAt" IS NULL
      LIMIT 1
    `);
    const parsed = TeamMembershipAccessRowsSchema.safeParse(rows);

    if (!parsed.success) {
      throw new Error(`findMembershipAccess returned unexpected rows: ${parsed.error.message}`);
    }

    const [row] = parsed.data;
    return row === undefined ? null : toTeamMembershipAccess(row);
  }

  public async isMemberBySlug(
    slug: string,
    userId: string,
    tx: TeamRepositoryParams = this.prisma,
  ): Promise<boolean> {
    const row = await tx.team.findFirst({
      where: { slug, deletedAt: null, members: { some: { userId } } },
      select: { id: true },
    });

    return row !== null;
  }

  public async listForUser(
    userId: string,
    tx: TeamRepositoryParams = this.prisma,
  ): Promise<TeamWithViewerRole[]> {
    const rows = await tx.team.findMany({
      where: { deletedAt: null, members: { some: { userId } } },
      orderBy: { createdAt: "desc" },
      include: { members: { where: { userId }, select: { role: true }, take: 1 } },
    });

    return rows;
  }

  public async listWithAccessAndLastTeamForUser(
    userId: string,
    tx: TeamRepositoryParams = this.prisma,
  ): Promise<TeamsWithViewerAccess> {
    const rows = await tx.$queryRaw<unknown>(Prisma.sql`
      SELECT ${teamColumns},
        m."role" AS "memberRole",
        s."plan" AS "subscriptionPlan", s."status" AS "subscriptionStatus",
        u."lastTeamId" AS "viewerLastTeamId"
      FROM "team_member" m
      JOIN "team" t ON t."id" = m."teamId"
      LEFT JOIN "team_subscription" s ON s."teamId" = t."id"
      LEFT JOIN "user" u ON u."id" = m."userId"
      WHERE m."userId" = ${userId} AND t."deletedAt" IS NULL
      ORDER BY t."createdAt" DESC
    `);
    const parsed = parseRawRows(
      "listWithAccessAndLastTeamForUser",
      TeamWithViewerAccessRowSchema,
      rows,
    );

    return {
      lastTeamId: parsed[0]?.viewerLastTeamId ?? null,
      teams: parsed.map(toTeamWithViewerAccess),
    };
  }

  public async setOnboardingPlan(
    id: string,
    plan: TeamPlan,
    interval: BillingInterval,
    tx: TeamRepositoryParams = this.prisma,
  ): Promise<Team> {
    return tx.team.update({
      where: { id },
      data: { onboardingPlan: plan, onboardingBillingInterval: interval },
    });
  }

  public async countActiveBySlug(
    slug: string,
    excludeTeamId: string | undefined,
    tx: TeamRepositoryParams = this.prisma,
  ): Promise<number> {
    return tx.team.count({
      where: {
        slug,
        deletedAt: null,
        ...(excludeTeamId === undefined ? {} : { id: { not: excludeTeamId } }),
      },
    });
  }

  public async listActiveSlugsIn(
    slugs: string[],
    tx: TeamRepositoryParams = this.prisma,
  ): Promise<string[]> {
    if (slugs.length === 0) {
      return [];
    }

    const rows = await collectChunked(slugs, async (chunk) =>
      tx.team.findMany({
        where: { slug: { in: chunk }, deletedAt: null },
        select: { slug: true },
      }),
    );

    return rows.map((row) => row.slug);
  }

  public async listPayingIdsWithLeads(
    window: LeadWindow,
    tx: TeamRepositoryParams = this.prisma,
  ): Promise<string[]> {
    const rows = await tx.team.findMany({
      where: { ...payingTeam, leads: { some: leadsInWindow(window) } },
      select: { id: true },
    });

    return rows.map(({ id }) => id);
  }

  public async update(
    id: string,
    data: TeamUpdate,
    tx: TeamRepositoryParams = this.prisma,
  ): Promise<Team> {
    return tx.team.update({ where: { id }, data });
  }

  public async softDelete(id: string, tx: TeamRepositoryParams = this.prisma): Promise<void> {
    await tx.team.update({ where: { id }, data: { deletedAt: new Date() } });
  }
}
