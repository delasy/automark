import type {
  Organization,
  OrganizationMembershipAccess,
  OrganizationRole,
  OrganizationSubscription,
  OrganizationWithViewerAccess,
  OrganizationWithViewerRole,
  Prisma,
} from "@huglead/db";
import {
  OrganizationRole as OrganizationRoleEnum,
  repositories,
  runNonAtomicSequence,
} from "@huglead/db";
import {
  errors,
  httpStatus,
  hugleadPlan,
  isReservedOrganizationSlug,
  limits,
  organization as organizationLimits,
} from "@huglead/shared/constants";
import type { SlugUnavailableReason } from "@huglead/shared/dtos";
import { slugFromName } from "@huglead/shared/utils";
import { organizationSlugSchema } from "@huglead/shared/validators";
import { HTTPException } from "hono/http-exception";
import { randomUUID } from "node:crypto";
import { organizationPlan as organizationPlanConstants } from "../constants/organization-plan.constant.js";
import { reportError } from "../lib/error-reporting.js";
import {
  defaultOrganizationName,
  organizationNameOf,
  STARTED_ORGANIZATION_NAME,
} from "../lib/organization-names.js";
import type { PaddleProvider } from "../lib/payments/paddle-provider.js";
import { timeStage } from "../lib/request-timing.js";
import type { OrganizationLogoService } from "./organization-logo.service.js";
import { requirePublicWebsite } from "./require-public-website.js";

export interface OrganizationWithMembership {
  organization: OrganizationWithViewerRole;
  viewerRole: OrganizationRole;
}

export interface OrganizationsWithLastOrganization {
  lastOrganization: OrganizationWithViewerAccess | null;
  organizations: OrganizationWithViewerAccess[];
}

export interface SlugAvailability {
  available: boolean;
  reason?: SlugUnavailableReason;
}

export interface OrganizationServiceDeps {
  paddle: Pick<PaddleProvider, "cancelSubscriptionImmediately">;
  organizationLogo: Pick<OrganizationLogoService, "remove">;
}

export interface StartOrganization {
  id: string;
  website: string | null;
}

export interface CreateOrganizationOptions {
  fixtureSubscription?: boolean;
}

type OrganizationCleanupStep = () => Promise<unknown>;

async function runOrganizationCleanupStep(
  op: string,
  organizationId: string,
  step: OrganizationCleanupStep,
): Promise<void> {
  try {
    await step();
  } catch (err) {
    reportError(err, { extra: { op, organizationId } });
  }
}

const ENSURE_ORGANIZATION_ATTEMPTS = 5;
const SLUG_SUFFIX_LENGTH = 8;

function randomSuffix(): string {
  return randomUUID().slice(0, SLUG_SUFFIX_LENGTH);
}

function fixtureSubscriptionOf(organizationId: string) {
  const currentPeriodStart = new Date();
  const currentPeriodEnd = new Date(currentPeriodStart);
  currentPeriodEnd.setUTCMonth(currentPeriodEnd.getUTCMonth() + 1);

  return {
    organizationId,
    plan: hugleadPlan.KEY,
    paddleSubscriptionId: `sub_e2e_${organizationId}`,
    status: "active",
    billingInterval: "month",
    currentPeriodStart,
    currentPeriodEnd,
  } as const;
}

export class OrganizationService {
  public constructor(private readonly deps: OrganizationServiceDeps) {}

  public async getMembershipAccess(
    organizationId: string,
    userId: string,
  ): Promise<OrganizationMembershipAccess | null> {
    return timeStage("membership", () =>
      repositories.organization.findMembershipAccess(organizationId, userId),
    );
  }

  public async isMemberBySlug(slug: string, userId: string): Promise<boolean> {
    return repositories.organization.isMemberBySlug(slug, userId);
  }

  public async listWithAccessAndLastOrganizationForUser(
    userId: string,
  ): Promise<OrganizationsWithLastOrganization> {
    const { lastOrganizationId, organizations } =
      await repositories.organization.listWithAccessAndLastOrganizationForUser(userId);
    const lastOrganization =
      lastOrganizationId === null
        ? undefined
        : organizations.find((organization) => organization.id === lastOrganizationId);

    return { lastOrganization: lastOrganization ?? null, organizations };
  }

  public async resolveLandingOrganizationWithAccess(
    userId: string,
  ): Promise<OrganizationWithViewerAccess | null> {
    const { lastOrganization, organizations } =
      await this.listWithAccessAndLastOrganizationForUser(userId);

    return lastOrganization ?? organizations[0] ?? null;
  }

  public async recordLastSeen(userId: string, organizationId: string): Promise<void> {
    await repositories.user.updateLastOrganization(userId, organizationId);
  }

  public async checkSlugAvailability(
    slug: string,
    excludeOrganizationId: string | undefined,
  ): Promise<SlugAvailability> {
    const parsed = organizationSlugSchema.safeParse(slug);

    if (!parsed.success) {
      return { available: false, reason: "invalid" };
    }

    if (isReservedOrganizationSlug(parsed.data)) {
      return { available: false, reason: "reserved" };
    }

    const count = await repositories.organization.countActiveBySlug(
      parsed.data,
      excludeOrganizationId,
    );

    if (count > 0) {
      return { available: false, reason: "taken" };
    }

    return { available: true };
  }

  public async create(
    userId: string,
    name: string,
    slug: string,
    options: CreateOrganizationOptions = {},
  ): Promise<Organization> {
    const normalizedSlug = this.requireWritableSlug(slug);
    const organizationId = randomUUID();

    return runNonAtomicSequence(async (client) => {
      await this.assertSlugFree(normalizedSlug, undefined, client);
      const organization = await repositories.organization.createForOwnerWithinLimit(
        { id: organizationId, name, slug: normalizedSlug },
        userId,
        {
          total: limits.MAX_ORGANIZATIONS_PER_USER,
          unpaid: limits.MAX_UNPAID_ORGANIZATIONS_PER_USER,
        },
        client,
      );

      if (organization === null) {
        throw new HTTPException(httpStatus.CONFLICT, { message: errors.CONFLICT });
      }

      if (options.fixtureSubscription === true) {
        await repositories.organizationSubscription.create(
          fixtureSubscriptionOf(organization.id),
          client,
        );
      }

      await repositories.user.updateLastOrganization(userId, organization.id, client);
      return organization;
    });
  }

  public async ensureForUser(
    userId: string,
    accountName: string,
  ): Promise<OrganizationWithViewerAccess> {
    const existing = await this.resolveLandingOrganizationWithAccess(userId);

    if (existing !== null) {
      return existing;
    }

    const name = defaultOrganizationName(accountName);

    for (let attempt = 0; attempt < ENSURE_ORGANIZATION_ATTEMPTS; attempt += 1) {
      const created = await repositories.organization.createForOwnerWithinLimit(
        { id: randomUUID(), name, slug: `org-${randomSuffix()}` },
        userId,
        { total: 1, unpaid: limits.MAX_UNPAID_ORGANIZATIONS_PER_USER },
      );

      if (created !== null) {
        await repositories.user.updateLastOrganization(userId, created.id);
      }

      const organization = await this.resolveLandingOrganizationWithAccess(userId);

      if (organization !== null) {
        return organization;
      }
    }

    throw new Error("No free slug found for the user's first organization");
  }

  public async startForUser(
    userId: string,
    { id, website }: StartOrganization,
  ): Promise<OrganizationWithViewerAccess> {
    const existing = await this.findOwned(id, userId);

    if (existing !== null) {
      return existing;
    }

    if (website !== null) {
      await requirePublicWebsite(website, false);
    }

    await repositories.organization.createForOwnerWithinLimit(
      { id, name: STARTED_ORGANIZATION_NAME, slug: `org-${randomSuffix()}` },
      userId,
      {
        total: limits.MAX_ORGANIZATIONS_PER_USER,
        unpaid: limits.MAX_UNPAID_ORGANIZATIONS_PER_USER,
      },
    );

    const started = await this.findOwned(id, userId);

    if (started === null) {
      throw new HTTPException(httpStatus.CONFLICT, { message: errors.ORGANIZATION_LIMIT_REACHED });
    }

    return started;
  }

  public async nameAfterCompany(organizationId: string, companyName: string): Promise<void> {
    const name = organizationNameOf(companyName);
    const organization = await repositories.organization.findById(organizationId);

    if (organization === null || organization.name === name) {
      return;
    }

    const slug = slugFromName(name);
    const { available } = await this.checkSlugAvailability(slug, organizationId);
    const shortened = slug.slice(0, organizationLimits.slug.MAX_LENGTH - SLUG_SUFFIX_LENGTH - 1);

    await repositories.organization.update(organizationId, {
      name,
      slug: available ? slug : `${shortened.replace(/-$/, "")}-${randomSuffix()}`,
    });
  }

  public async update(
    organizationId: string,
    update: { name?: string; slug?: string },
  ): Promise<Organization> {
    const normalizedSlug =
      update.slug === undefined ? undefined : this.requireWritableSlug(update.slug);

    return runNonAtomicSequence(async (tx) => {
      const existing = await repositories.organization.findById(organizationId, tx);

      if (!existing) {
        throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
      }

      if (normalizedSlug !== undefined && normalizedSlug !== existing.slug) {
        await this.assertSlugFree(normalizedSlug, organizationId, tx);
      }

      return repositories.organization.update(
        organizationId,
        {
          ...(update.name === undefined ? {} : { name: update.name }),
          ...(normalizedSlug === undefined ? {} : { slug: normalizedSlug }),
        },
        tx,
      );
    });
  }

  public async softDelete(organizationId: string, userId: string): Promise<void> {
    const { subscription, organization } = await runNonAtomicSequence(async (tx) => {
      const organization = await repositories.organization.findById(organizationId, tx);

      if (!organization) {
        throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
      }

      const [fallbackOrganization] = (
        await repositories.organization.listForUser(userId, tx)
      ).filter((t) => t.id !== organizationId);

      if (!fallbackOrganization) {
        throw new HTTPException(httpStatus.CONFLICT, { message: errors.CONFLICT });
      }

      const subscription = await repositories.organizationSubscription.findByOrganizationId(
        organizationId,
        tx,
      );

      const user = await repositories.user.findById(userId, tx);

      if (user?.lastOrganizationId === organizationId) {
        await repositories.user.updateLastOrganization(userId, fallbackOrganization.id, tx);
      }

      await repositories.organization.softDelete(organizationId, tx);

      await runOrganizationCleanupStep("organization-membership-delete", organizationId, () =>
        repositories.organizationMember.deleteByOrganization(organizationId, tx),
      );

      return { subscription, organization };
    });

    await this.cancelSubscriptionNow(subscription);
    await runOrganizationCleanupStep("organization-logo-remove", organizationId, () =>
      this.deps.organizationLogo.remove(organization),
    );
  }

  private async findOwned(
    organizationId: string,
    userId: string,
  ): Promise<OrganizationWithViewerAccess | null> {
    const { organizations } = await this.listWithAccessAndLastOrganizationForUser(userId);

    return (
      organizations.find(
        ({ id, members }) =>
          id === organizationId && members[0]?.role === OrganizationRoleEnum.owner,
      ) ?? null
    );
  }

  private async cancelSubscriptionNow(
    subscription: OrganizationSubscription | null,
  ): Promise<void> {
    if (subscription === null || subscription.status === "canceled") {
      return;
    }

    try {
      await this.deps.paddle.cancelSubscriptionImmediately(subscription.paddleSubscriptionId);

      await repositories.organizationSubscription.update(subscription.id, {
        status: "canceled",
        ...organizationPlanConstants.CLEARED_PENDING,
      });
    } catch (err) {
      reportError(err, {
        extra: {
          phase: "organization_delete_subscription_cancel",
          organizationId: subscription.organizationId,
          paddleSubscriptionId: subscription.paddleSubscriptionId,
        },
      });
    }
  }

  private requireWritableSlug(slug: string): string {
    const parsed = organizationSlugSchema.safeParse(slug);

    if (!parsed.success) {
      throw new HTTPException(httpStatus.BAD_REQUEST, { message: errors.INVALID_DATA });
    }

    if (isReservedOrganizationSlug(parsed.data)) {
      throw new HTTPException(httpStatus.CONFLICT, { message: errors.CONFLICT });
    }

    return parsed.data;
  }

  private async assertSlugFree(
    slug: string,
    excludeOrganizationId: string | undefined,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    const count = await repositories.organization.countActiveBySlug(
      slug,
      excludeOrganizationId,
      tx,
    );

    if (count > 0) {
      throw new HTTPException(httpStatus.CONFLICT, { message: errors.CONFLICT });
    }
  }
}

export const isOrganizationOwner = (role: OrganizationRole): boolean =>
  role === OrganizationRoleEnum.owner;

export const isOrganizationAdmin = (role: OrganizationRole): boolean =>
  role === OrganizationRoleEnum.owner || role === OrganizationRoleEnum.admin;
