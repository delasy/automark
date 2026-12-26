import type { BillingInterval, OrganizationPlan } from "@huglead/storage-values";
import {
  BillingIntervalSchema,
  OrganizationPlanKeySchema,
  OrganizationPlanStatusSchema,
  OrganizationRoleSchema,
} from "@huglead/storage-values";
import type { Organization as OrganizationRow } from "@prisma/client";
import { Prisma } from "@prisma/client";
import * as z from "zod";
import { collectChunked, countChunked, D1DateSchema } from "../d1-columns.js";
import { leadsInWindow, type LeadWindow } from "./lead.repository.js";
import { neverPaidSql, payingOrganization, paysSql } from "./live-subscriber.js";
import { unpaidCostSinceSql } from "./provider-usage.repository.js";
import { IdRowSchema, parseRawRows } from "./row-page.js";

export type Organization = OrganizationRow;

export type OrganizationCreate = Prisma.OrganizationCreateManyInput;

export type OrganizationUpdate = Prisma.OrganizationUpdateManyMutationInput;

export type OrganizationWithViewerRole = Prisma.OrganizationGetPayload<{
  include: { members: { select: { role: true } } };
}>;

export const organizationAccessSelect = {
  id: true,
  subscription: { select: { plan: true, status: true } },
} satisfies Prisma.OrganizationSelect;

export type OrganizationAccessProjection = Prisma.OrganizationGetPayload<{
  select: typeof organizationAccessSelect;
}>;

const OrganizationAccessColumnsSchema = z.object({
  subscriptionPlan: OrganizationPlanKeySchema.nullable(),
  subscriptionStatus: OrganizationPlanStatusSchema.nullable(),
});

type OrganizationAccessColumns = z.infer<typeof OrganizationAccessColumnsSchema>;

function toSubscriptionAccess({
  subscriptionPlan,
  subscriptionStatus,
}: OrganizationAccessColumns): OrganizationAccessProjection["subscription"] {
  return subscriptionPlan === null || subscriptionStatus === null
    ? null
    : { plan: subscriptionPlan, status: subscriptionStatus };
}

export interface OrganizationMembershipAccess {
  organization: OrganizationWithViewerRole;
  access: OrganizationAccessProjection;
}

const OrganizationColumnsSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  onboardingPlan: OrganizationPlanKeySchema.nullable(),
  onboardingBillingInterval: BillingIntervalSchema.nullable(),
  logoKey: z.string().nullable(),
  previewUsedAt: D1DateSchema.nullable(),
  createdAt: D1DateSchema,
  updatedAt: D1DateSchema,
  deletedAt: D1DateSchema.nullable(),
});

const organizationColumns = Prisma.sql`
  o."id", o."name", o."slug", o."onboardingPlan", o."onboardingBillingInterval",
  o."logoKey", o."previewUsedAt", o."createdAt", o."updatedAt", o."deletedAt"
`;

const OrganizationMembershipAccessRowsSchema = z.array(
  OrganizationColumnsSchema.extend({
    memberRole: OrganizationRoleSchema,
    ...OrganizationAccessColumnsSchema.shape,
  }),
);

type OrganizationMembershipAccessRow = z.infer<
  typeof OrganizationMembershipAccessRowsSchema
>[number];

function toOrganizationMembershipAccess(
  row: OrganizationMembershipAccessRow,
): OrganizationMembershipAccess {
  const { memberRole, subscriptionPlan, subscriptionStatus, ...organization } = row;

  return {
    organization: { ...organization, members: [{ role: memberRole }] },
    access: {
      id: organization.id,
      subscription: toSubscriptionAccess({ subscriptionPlan, subscriptionStatus }),
    },
  };
}

const organizationCapAccessSelect = {
  id: true,
  subscription: {
    select: { plan: true, status: true, pendingPlan: true, pendingEffectiveAt: true },
  },
} satisfies Prisma.OrganizationSelect;

export type OrganizationCapAccessProjection = Prisma.OrganizationGetPayload<{
  select: typeof organizationCapAccessSelect;
}>;

export type OrganizationWithViewerAccess = Prisma.OrganizationGetPayload<{
  include: {
    members: { select: { role: true } };
    subscription: { select: { plan: true; status: true } };
  };
}>;

export interface OrganizationsWithViewerAccess {
  lastOrganizationId: string | null;
  organizations: OrganizationWithViewerAccess[];
}

const OrganizationWithViewerAccessRowSchema = OrganizationColumnsSchema.extend({
  memberRole: OrganizationRoleSchema,
  ...OrganizationAccessColumnsSchema.shape,
  viewerLastOrganizationId: z.string().nullable(),
});

type OrganizationWithViewerAccessRow = z.infer<typeof OrganizationWithViewerAccessRowSchema>;

function toOrganizationWithViewerAccess(
  row: OrganizationWithViewerAccessRow,
): OrganizationWithViewerAccess {
  const {
    memberRole,
    subscriptionPlan,
    subscriptionStatus,
    viewerLastOrganizationId: _viewerLastOrganizationId,
    ...organization
  } = row;

  return {
    ...organization,
    members: [{ role: memberRole }],
    subscription: toSubscriptionAccess({ subscriptionPlan, subscriptionStatus }),
  };
}

const unfinishedDeletionSelect = {
  id: true,
  logoKey: true,
  subscription: { select: { id: true, paddleSubscriptionId: true, status: true } },
} satisfies Prisma.OrganizationSelect;

export type UnfinishedDeletion = Prisma.OrganizationGetPayload<{
  select: typeof unfinishedDeletionSelect;
}>;

const unfinishedDeletion = {
  deletedAt: { not: null },
  OR: [{ logoKey: { not: null } }, { subscription: { is: { status: { not: "canceled" } } } }],
} satisfies Prisma.OrganizationWhereInput;

interface OwnerLimits {
  total: number;
  unpaid: number;
}

export interface PreviewUseInput {
  budget: { capMicros: number; previewMicros: number; since: Date };
  maxUnpaid: number;
  now: Date;
  openSince: Date;
  organizationId: string;
  userId: string;
}

function ownedSql(userId: string, hasAccess: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`
    SELECT o."id" FROM "organization_member" owner
    JOIN "organization" o ON o."id" = owner."organizationId" AND o."deletedAt" IS NULL
    WHERE owner."userId" = ${userId} AND owner."role" = 'owner' AND ${hasAccess}
  `;
}

function unpaidOwnedCountSql(userId: string): Prisma.Sql {
  return Prisma.sql`(SELECT count(*) FROM (${ownedSql(userId, Prisma.sql`NOT ${paysSql}`)}))`;
}

export interface OrganizationDelegate {
  count(args: { where: { slug: string; deletedAt: null; id?: { not: string } } }): Promise<number>;
  create(args: {
    data: Prisma.OrganizationCreateInput | Prisma.OrganizationUncheckedCreateInput;
  }): Promise<OrganizationRow>;
  findFirst<T extends Prisma.OrganizationFindFirstArgs>(
    args: Prisma.SelectSubset<T, Prisma.OrganizationFindFirstArgs>,
  ): Promise<Prisma.OrganizationGetPayload<T> | null>;
  findMany<T extends Prisma.OrganizationFindManyArgs>(
    args?: Prisma.SelectSubset<T, Prisma.OrganizationFindManyArgs>,
  ): Promise<Array<Prisma.OrganizationGetPayload<T>>>;
  update(args: {
    where: { id: string };
    data: Prisma.OrganizationUpdateInput;
  }): Promise<OrganizationRow>;
  updateMany(args: {
    where: Prisma.OrganizationWhereInput;
    data: Prisma.OrganizationUpdateManyMutationInput | Prisma.OrganizationUncheckedUpdateManyInput;
  }): Promise<{ count: number }>;
}

export interface OrganizationRepositoryParams {
  organization: OrganizationDelegate;
  $executeRaw(query: Prisma.Sql): Promise<number>;
  $queryRaw<T = unknown>(query: Prisma.Sql): Promise<T>;
}

export class OrganizationRepository {
  public constructor(private readonly prisma: OrganizationRepositoryParams) {}

  public async create(
    data: OrganizationCreate,
    tx: OrganizationRepositoryParams = this.prisma,
  ): Promise<Organization> {
    return tx.organization.create({ data });
  }

  public async createForOwnerWithinLimit(
    data: OrganizationCreate & { id: string },
    userId: string,
    limits: OwnerLimits,
    tx: OrganizationRepositoryParams = this.prisma,
  ): Promise<Organization | null> {
    const inserted = await tx.$executeRaw(Prisma.sql`
      INSERT INTO "organization" ("id", "name", "slug", "createdByUserId", "createdAt", "updatedAt")
      SELECT ${data.id}, ${data.name}, ${data.slug}, ${userId}, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
      WHERE (
        SELECT count(*) FROM "organization_member" membership
        JOIN "organization" existing ON existing."id" = membership."organizationId"
        WHERE membership."userId" = ${userId} AND existing."deletedAt" IS NULL
      ) < ${limits.total}
        AND ${unpaidOwnedCountSql(userId)} < ${limits.unpaid}
      ON CONFLICT DO NOTHING
    `);

    return inserted === 0 ? null : this.findById(data.id, tx);
  }

  public async ownsPaying(
    userId: string,
    tx: OrganizationRepositoryParams = this.prisma,
  ): Promise<boolean> {
    const owned = await tx.$queryRaw(Prisma.sql`${ownedSql(userId, paysSql)} LIMIT 1`);
    return parseRawRows("ownsPaying", IdRowSchema, owned).length > 0;
  }

  public async usePreview(
    { budget, maxUnpaid, now, openSince, organizationId, userId }: PreviewUseInput,
    tx: OrganizationRepositoryParams = this.prisma,
  ): Promise<boolean> {
    const used = await tx.$executeRaw(Prisma.sql`
      UPDATE "organization" AS o SET "previewUsedAt" = ${now}, "updatedAt" = ${now}
      WHERE o."id" = ${organizationId}
        AND (o."previewUsedAt" IS NULL OR o."previewUsedAt" <= ${openSince})
        AND o."id" IN (${ownedSql(userId, neverPaidSql)})
        AND NOT EXISTS (
          SELECT 1 FROM "product_query" searched WHERE searched."organizationId" = o."id"
        )
        AND ${unpaidOwnedCountSql(userId)} <= ${maxUnpaid}
        AND ${unpaidCostSinceSql(budget.since)} + ${budget.previewMicros} * (
          1 + (SELECT count(*) FROM "organization" open WHERE open."previewUsedAt" > ${openSince})
        ) <= ${budget.capMicros}
    `);

    return used > 0;
  }

  public async giveBackPreview(
    id: string,
    usedAt: Date,
    tx: OrganizationRepositoryParams = this.prisma,
  ): Promise<void> {
    await tx.organization.updateMany({
      where: { id, previewUsedAt: usedAt },
      data: { previewUsedAt: null },
    });
  }

  public async findById(
    id: string,
    tx: OrganizationRepositoryParams = this.prisma,
  ): Promise<Organization | null> {
    const row = await tx.organization.findFirst({ where: { id, deletedAt: null } });
    return row;
  }

  public async findCapAccessById(
    id: string,
    tx: OrganizationRepositoryParams = this.prisma,
  ): Promise<OrganizationCapAccessProjection | null> {
    const row = await tx.organization.findFirst({
      where: { id, deletedAt: null },
      select: organizationCapAccessSelect,
    });

    return row;
  }

  public async findMembershipAccess(
    organizationId: string,
    userId: string,
    tx: OrganizationRepositoryParams = this.prisma,
  ): Promise<OrganizationMembershipAccess | null> {
    const rows = await tx.$queryRaw<unknown>(Prisma.sql`
      SELECT ${organizationColumns},
        m."role" AS "memberRole",
        s."plan" AS "subscriptionPlan", s."status" AS "subscriptionStatus"
      FROM "organization" o
      JOIN "organization_member" m ON m."organizationId" = o."id" AND m."userId" = ${userId}
      LEFT JOIN "organization_subscription" s ON s."organizationId" = o."id"
      WHERE o."id" = ${organizationId} AND o."deletedAt" IS NULL
      LIMIT 1
    `);
    const parsed = OrganizationMembershipAccessRowsSchema.safeParse(rows);

    if (!parsed.success) {
      throw new Error(`findMembershipAccess returned unexpected rows: ${parsed.error.message}`);
    }

    const [row] = parsed.data;
    return row === undefined ? null : toOrganizationMembershipAccess(row);
  }

  public async isMemberBySlug(
    slug: string,
    userId: string,
    tx: OrganizationRepositoryParams = this.prisma,
  ): Promise<boolean> {
    const row = await tx.organization.findFirst({
      where: { slug, deletedAt: null, members: { some: { userId } } },
      select: { id: true },
    });

    return row !== null;
  }

  public async listForUser(
    userId: string,
    tx: OrganizationRepositoryParams = this.prisma,
  ): Promise<OrganizationWithViewerRole[]> {
    const rows = await tx.organization.findMany({
      where: { deletedAt: null, members: { some: { userId } } },
      orderBy: { createdAt: "desc" },
      include: { members: { where: { userId }, select: { role: true }, take: 1 } },
    });

    return rows;
  }

  public async listWithAccessAndLastOrganizationForUser(
    userId: string,
    tx: OrganizationRepositoryParams = this.prisma,
  ): Promise<OrganizationsWithViewerAccess> {
    const rows = await tx.$queryRaw<unknown>(Prisma.sql`
      SELECT ${organizationColumns},
        m."role" AS "memberRole",
        s."plan" AS "subscriptionPlan", s."status" AS "subscriptionStatus",
        u."lastOrganizationId" AS "viewerLastOrganizationId"
      FROM "organization_member" m
      JOIN "organization" o ON o."id" = m."organizationId"
      LEFT JOIN "organization_subscription" s ON s."organizationId" = o."id"
      LEFT JOIN "user" u ON u."id" = m."userId"
      WHERE m."userId" = ${userId} AND o."deletedAt" IS NULL
      ORDER BY o."createdAt" DESC
    `);
    const parsed = parseRawRows(
      "listWithAccessAndLastOrganizationForUser",
      OrganizationWithViewerAccessRowSchema,
      rows,
    );

    return {
      lastOrganizationId: parsed[0]?.viewerLastOrganizationId ?? null,
      organizations: parsed.map(toOrganizationWithViewerAccess),
    };
  }

  public async setOnboardingPlan(
    id: string,
    plan: OrganizationPlan,
    interval: BillingInterval,
    tx: OrganizationRepositoryParams = this.prisma,
  ): Promise<Organization> {
    return tx.organization.update({
      where: { id },
      data: { onboardingPlan: plan, onboardingBillingInterval: interval },
    });
  }

  public async countActiveBySlug(
    slug: string,
    excludeOrganizationId: string | undefined,
    tx: OrganizationRepositoryParams = this.prisma,
  ): Promise<number> {
    return tx.organization.count({
      where: {
        slug,
        deletedAt: null,
        ...(excludeOrganizationId === undefined ? {} : { id: { not: excludeOrganizationId } }),
      },
    });
  }

  public async listActiveSlugsIn(
    slugs: string[],
    tx: OrganizationRepositoryParams = this.prisma,
  ): Promise<string[]> {
    if (slugs.length === 0) {
      return [];
    }

    const rows = await collectChunked(slugs, async (chunk) =>
      tx.organization.findMany({
        where: { slug: { in: chunk }, deletedAt: null },
        select: { slug: true },
      }),
    );

    return rows.map((row) => row.slug);
  }

  public async listPayingIdsWithLeads(
    window: LeadWindow,
    tx: OrganizationRepositoryParams = this.prisma,
  ): Promise<string[]> {
    const rows = await tx.organization.findMany({
      where: { ...payingOrganization, leads: { some: leadsInWindow(window) } },
      select: { id: true },
    });

    return rows.map(({ id }) => id);
  }

  public async update(
    id: string,
    data: OrganizationUpdate,
    tx: OrganizationRepositoryParams = this.prisma,
  ): Promise<Organization> {
    return tx.organization.update({ where: { id }, data });
  }

  public async replaceLogo(
    id: string,
    from: string | null,
    to: string | null,
    tx: OrganizationRepositoryParams = this.prisma,
  ): Promise<boolean> {
    const { count } = await tx.organization.updateMany({
      where: { id, logoKey: from, deletedAt: null },
      data: { logoKey: to },
    });

    return count === 1;
  }

  public async softDelete(
    id: string,
    logoFolder: string,
    tx: OrganizationRepositoryParams = this.prisma,
  ): Promise<void> {
    await tx.organization.update({
      where: { id },
      data: { deletedAt: new Date(), logoKey: logoFolder },
    });
  }

  public async findUnfinishedDeletion(
    id: string,
    tx: OrganizationRepositoryParams = this.prisma,
  ): Promise<UnfinishedDeletion | null> {
    return tx.organization.findFirst({
      where: { ...unfinishedDeletion, id },
      select: unfinishedDeletionSelect,
    });
  }

  public async listUnfinishedDeletions(
    limit: number,
    tx: OrganizationRepositoryParams = this.prisma,
  ): Promise<UnfinishedDeletion[]> {
    return tx.organization.findMany({
      where: unfinishedDeletion,
      select: unfinishedDeletionSelect,
      orderBy: { updatedAt: "asc" },
      take: limit,
    });
  }

  public async postponeDeletions(
    ids: readonly string[],
    tx: OrganizationRepositoryParams = this.prisma,
  ): Promise<void> {
    await countChunked(ids, async (chunk) => {
      const { count } = await tx.organization.updateMany({
        where: { id: { in: chunk }, deletedAt: { not: null } },
        data: { updatedAt: new Date() },
      });

      return count;
    });
  }

  public async clearDeletedLogo(
    id: string,
    logoKey: string,
    deletedBefore: Date,
    tx: OrganizationRepositoryParams = this.prisma,
  ): Promise<void> {
    await tx.organization.updateMany({
      where: { id, logoKey, deletedAt: { lte: deletedBefore } },
      data: { logoKey: null },
    });
  }
}
