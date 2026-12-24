import type { Prisma, TeamAccessProjection, TeamSubscription } from "@huglead/db";
import { repositories } from "@huglead/db";
import { accessibleSubscriptionStatuses, errors, httpStatus } from "@huglead/shared/constants";
import type { TeamAccessStateDto, TeamPlanViewInput } from "@huglead/shared/dtos";
import { HTTPException } from "hono/http-exception";

export interface OnboardingTeamState {
  subscription: object | null;
}

export function teamNeedsOnboarding(team: OnboardingTeamState): boolean {
  return team.subscription === null;
}

const ACCESSIBLE_SUBSCRIPTION_STATUSES: ReadonlySet<TeamSubscription["status"]> = new Set<
  TeamSubscription["status"]
>(accessibleSubscriptionStatuses);

type SubscriptionStatusProjection = Pick<TeamSubscription, "status">;

function toAccessState(subscription: SubscriptionStatusProjection | null): TeamAccessStateDto {
  return subscription !== null && ACCESSIBLE_SUBSCRIPTION_STATUSES.has(subscription.status)
    ? "normal"
    : "restricted";
}

export class TeamAccessRestrictedError extends HTTPException {
  public constructor(public readonly teamId: string) {
    super(httpStatus.PAYMENT_REQUIRED, { message: errors.TEAM_ACCESS_RESTRICTED });
  }
}

export class TeamPlanService {
  public resolveAccessState(
    access: Pick<TeamAccessProjection, "subscription">,
  ): TeamAccessStateDto {
    return toAccessState(access.subscription);
  }

  public async getPlanView(teamId: string): Promise<TeamPlanViewInput> {
    const subscription = await repositories.teamSubscription.findByTeamId(teamId);

    return {
      accessState: toAccessState(subscription),
      status: subscription?.status ?? null,
      currentPeriodStart: subscription?.currentPeriodStart ?? null,
      currentPeriodEnd: subscription?.currentPeriodEnd ?? null,
      cancelsAt: subscription?.pendingCancel === true ? subscription.pendingEffectiveAt : null,
    };
  }

  public async assertTeamAccessible(teamId: string, tx?: Prisma.TransactionClient): Promise<void> {
    const subscription = await repositories.teamSubscription.findByTeamId(teamId, tx);

    if (toAccessState(subscription) === "restricted") {
      throw new TeamAccessRestrictedError(teamId);
    }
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
}

export const teamPlanService: TeamPlanService = new TeamPlanService();
