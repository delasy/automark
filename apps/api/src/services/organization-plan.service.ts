import type { OrganizationAccessProjection, OrganizationSubscription, Prisma } from "@huglead/db";
import { repositories } from "@huglead/db";
import { accessibleSubscriptionStatuses, errors, httpStatus } from "@huglead/shared/constants";
import type { OrganizationAccessStateDto, OrganizationPlanViewInput } from "@huglead/shared/dtos";
import { HTTPException } from "hono/http-exception";

export interface OnboardingOrganizationState {
  subscription: object | null;
}

export function organizationNeedsOnboarding(organization: OnboardingOrganizationState): boolean {
  return organization.subscription === null;
}

const ACCESSIBLE_SUBSCRIPTION_STATUSES: ReadonlySet<OrganizationSubscription["status"]> = new Set<
  OrganizationSubscription["status"]
>(accessibleSubscriptionStatuses);

type SubscriptionStatusProjection = Pick<OrganizationSubscription, "status">;

function toAccessState(
  subscription: SubscriptionStatusProjection | null,
): OrganizationAccessStateDto {
  return subscription !== null && ACCESSIBLE_SUBSCRIPTION_STATUSES.has(subscription.status)
    ? "normal"
    : "restricted";
}

export class OrganizationAccessRestrictedError extends HTTPException {
  public constructor(public readonly organizationId: string) {
    super(httpStatus.PAYMENT_REQUIRED, { message: errors.ORGANIZATION_ACCESS_RESTRICTED });
  }
}

export class OrganizationPlanService {
  public resolveAccessState(
    access: Pick<OrganizationAccessProjection, "subscription">,
  ): OrganizationAccessStateDto {
    return toAccessState(access.subscription);
  }

  public async getPlanView(organizationId: string): Promise<OrganizationPlanViewInput> {
    const subscription =
      await repositories.organizationSubscription.findByOrganizationId(organizationId);

    return {
      accessState: toAccessState(subscription),
      status: subscription?.status ?? null,
      currentPeriodStart: subscription?.currentPeriodStart ?? null,
      currentPeriodEnd: subscription?.currentPeriodEnd ?? null,
      cancelsAt: subscription?.pendingCancel === true ? subscription.pendingEffectiveAt : null,
    };
  }

  public async assertOrganizationAccessible(
    organizationId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const subscription = await repositories.organizationSubscription.findByOrganizationId(
      organizationId,
      tx,
    );

    if (toAccessState(subscription) === "restricted") {
      throw new OrganizationAccessRestrictedError(organizationId);
    }
  }

  public assertAccessible(
    access: OrganizationAccessProjection | null,
  ): asserts access is OrganizationAccessProjection {
    if (access === null) {
      throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
    }

    if (this.resolveAccessState(access) === "restricted") {
      throw new OrganizationAccessRestrictedError(access.id);
    }
  }
}

export const organizationPlanService: OrganizationPlanService = new OrganizationPlanService();
