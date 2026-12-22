import type {
  BillingInterval,
  Prisma,
  Team,
  TeamAccessProjection,
  TeamCapAccessProjection,
  TeamPlan,
  TeamSubscription,
} from "@automark/db";
import { repositories } from "@automark/db";
import type { PlanCapResource } from "@automark/shared/constants";
import {
  accessibleSubscriptionStatuses,
  errors,
  heldPlanLimits,
  httpStatus,
  planLimits,
  planRank,
} from "@automark/shared/constants";
import type {
  ScheduledPlanDowngradeInput,
  TeamAccessStateDto,
  TeamPlanViewInput,
} from "@automark/shared/dtos";
import { HTTPException } from "hono/http-exception";

export interface TeamCapPlan {
  plan: TeamPlan;
  scheduledDowngrade: ScheduledPlanDowngradeInput | null;
}

export interface HeldPlanCap {
  cap: number | null;
  heldBy: ScheduledPlanDowngradeInput | null;
}

export function resolveHeldCap(capPlan: TeamCapPlan, resource: PlanCapResource): HeldPlanCap {
  const cap = planLimits[capPlan.plan][resource];
  const downgrade = capPlan.scheduledDowngrade;

  if (downgrade === null) {
    return { cap, heldBy: null };
  }

  const held = heldPlanLimits(capPlan.plan, downgrade.plan)[resource];
  return held === cap ? { cap, heldBy: null } : { cap: held, heldBy: downgrade };
}

export interface OnboardingTeamState {
  subscription: object | null;
}

export function teamNeedsOnboarding(team: OnboardingTeamState): boolean {
  return team.subscription === null;
}

type AccessibleTeamSubscription = TeamSubscription & {
  status: (typeof accessibleSubscriptionStatuses)[number];
};

export const ACCESSIBLE_SUBSCRIPTION_STATUSES: ReadonlySet<TeamSubscription["status"]> = new Set<
  TeamSubscription["status"]
>(accessibleSubscriptionStatuses);

type TeamPlanProjection = Pick<TeamAccessProjection, "subscription">;

export function effectivePlanOf(access: TeamPlanProjection): TeamPlan | null {
  return access.subscription !== null &&
    ACCESSIBLE_SUBSCRIPTION_STATUSES.has(access.subscription.status)
    ? access.subscription.plan
    : null;
}

export class TeamAccessRestrictedError extends HTTPException {
  public constructor(public readonly teamId: string) {
    super(httpStatus.PAYMENT_REQUIRED, { message: errors.TEAM_ACCESS_RESTRICTED });
  }
}

export class PlanLimitReachedError extends HTTPException {
  public constructor(
    public readonly plan: TeamPlan,
    public readonly scheduledDowngrade: ScheduledPlanDowngradeInput | null = null,
  ) {
    super(httpStatus.CONFLICT, { message: errors.PLAN_LIMIT_REACHED });
  }
}

export class TeamPlanService {
  public async getCapPlan(teamId: string, tx?: Prisma.TransactionClient): Promise<TeamCapPlan> {
    const access = await repositories.team.findCapAccessById(teamId, tx);
    return this.toCapPlan(access);
  }

  public resolveAccessState(access: TeamPlanProjection): TeamAccessStateDto {
    return effectivePlanOf(access) === null ? "restricted" : "normal";
  }

  public async getEntitlements(
    teamId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<TeamPlanViewInput> {
    const [team, subscription, memberCount, trialEligible] = await Promise.all([
      repositories.team.findById(teamId, tx),
      repositories.teamSubscription.findByTeamId(teamId, tx),
      repositories.teamMember.countForTeam(teamId, tx),
      this.isTrialEligible(teamId, tx),
    ]);

    if (team === null) {
      throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
    }

    return this.toEntitlements(team, subscription, memberCount, trialEligible);
  }

  public async isTrialEligible(teamId: string, tx?: Prisma.TransactionClient): Promise<boolean> {
    const eligible = await repositories.teamMember.findTrialEligibleTeamIds([teamId], tx);
    return eligible.has(teamId);
  }

  public async setOnboardingPlan(
    teamId: string,
    plan: TeamPlan,
    interval: BillingInterval,
  ): Promise<void> {
    const [team, subscription] = await Promise.all([
      repositories.team.findById(teamId),
      repositories.teamSubscription.findByTeamId(teamId),
    ]);

    if (team === null) {
      throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
    }

    if (subscription !== null) {
      throw new HTTPException(httpStatus.CONFLICT, { message: errors.CONFLICT });
    }

    await repositories.team.setOnboardingPlan(teamId, plan, interval);
  }

  public assertAccessible(
    access: TeamAccessProjection | null,
  ): asserts access is TeamAccessProjection {
    if (access === null) {
      throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
    }

    if (this.resolveAccessState(access) === "restricted") {
      throw new TeamAccessRestrictedError(access.id);
    }
  }

  private isSubscriptionAccessible(
    subscription: TeamSubscription | null,
  ): subscription is AccessibleTeamSubscription {
    return subscription !== null && ACCESSIBLE_SUBSCRIPTION_STATUSES.has(subscription.status);
  }

  private toCapPlan(access: TeamCapAccessProjection | null): TeamCapPlan {
    if (access === null) {
      throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
    }

    const plan = effectivePlanOf(access);

    if (plan === null) {
      throw new TeamAccessRestrictedError(access.id);
    }

    const subscription = access.subscription;

    if (
      subscription === null ||
      subscription.pendingPlan === null ||
      subscription.pendingEffectiveAt === null ||
      planRank[subscription.pendingPlan] >= planRank[plan]
    ) {
      return { plan, scheduledDowngrade: null };
    }

    return {
      plan,
      scheduledDowngrade: {
        plan: subscription.pendingPlan,
        effectiveAt: subscription.pendingEffectiveAt,
      },
    };
  }

  private toEntitlements(
    team: Team,
    subscription: TeamSubscription | null,
    memberCount: number,
    trialEligible: boolean,
  ): TeamPlanViewInput {
    const accessible = this.isSubscriptionAccessible(subscription);
    const plan = subscription?.plan ?? null;

    return {
      plan,
      onboardingPlan: subscription === null ? team.onboardingPlan : null,
      onboardingBillingInterval: subscription === null ? team.onboardingBillingInterval : null,
      accessState: accessible ? "normal" : "restricted",
      status: subscription?.status ?? null,
      billingInterval: subscription?.billingInterval ?? null,
      trialEligible,
      memberCount,
      limits: accessible && plan !== null ? planLimits[plan] : null,
      currentPeriodStart: subscription?.currentPeriodStart ?? null,
      currentPeriodEnd: subscription?.currentPeriodEnd ?? null,
      pendingChange:
        subscription === null || subscription.pendingEffectiveAt === null
          ? null
          : {
              plan: subscription.pendingPlan,
              interval: subscription.pendingBillingInterval,
              cancel: subscription.pendingCancel,
              effectiveAt: subscription.pendingEffectiveAt,
            },
    };
  }
}

export const teamPlanService: TeamPlanService = new TeamPlanService();
