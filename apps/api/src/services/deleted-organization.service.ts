import { repositories, type UnfinishedDeletion } from "@huglead/db";
import { organizationPlan as organizationPlanConstants } from "../constants/organization-plan.constant.js";
import { reportFailure } from "../engine/report-failure.js";
import type { PaddleProvider } from "../lib/payments/paddle-provider.js";
import type { OrganizationLogoService } from "./organization-logo.service.js";

export interface DeletedOrganizationServiceDeps {
  organizationLogo: Pick<OrganizationLogoService, "deleteAllFiles">;
  paddle: Pick<PaddleProvider, "cancelSubscriptionImmediately" | "getSubscription">;
}

type LeftSubscription = NonNullable<UnfinishedDeletion["subscription"]>;

const DELETIONS_PER_RUN = 20;

export class DeletedOrganizationService {
  public constructor(private readonly deps: DeletedOrganizationServiceDeps) {}

  public async finish(organizationId: string): Promise<void> {
    await reportFailure(
      "organization_delete_finish",
      async () => {
        const deletion = await repositories.organization.findUnfinishedDeletion(organizationId);

        if (deletion !== null) {
          await this.finishSteps(deletion);
        }
      },
      { organizationId },
    );
  }

  public async finishAll(): Promise<void> {
    const deletions = await repositories.organization.listUnfinishedDeletions(DELETIONS_PER_RUN);
    await repositories.organization.postponeDeletions(deletions.map(({ id }) => id));

    for (const deletion of deletions) {
      await this.finishSteps(deletion);
    }
  }

  private async finishSteps({
    id: organizationId,
    logoKey,
    subscription,
  }: UnfinishedDeletion): Promise<void> {
    if (subscription !== null && subscription.status !== "canceled") {
      const { paddleSubscriptionId } = subscription;

      await reportFailure(
        "organization_delete_subscription_cancel",
        () => this.endSubscription(subscription),
        { organizationId, paddleSubscriptionId },
      );
    }

    if (logoKey !== null) {
      await reportFailure(
        "organization_delete_logo_files",
        () => this.deps.organizationLogo.deleteAllFiles(organizationId, logoKey),
        { organizationId },
      );
    }
  }

  private async endSubscription({ id, paddleSubscriptionId }: LeftSubscription): Promise<void> {
    const calledAt = new Date();

    try {
      await this.deps.paddle.cancelSubscriptionImmediately(paddleSubscriptionId);
    } catch (err) {
      const subscription = await this.deps.paddle.getSubscription(paddleSubscriptionId);

      if (subscription?.status !== "canceled") {
        throw err;
      }
    }

    await repositories.organizationSubscription.updateIfNoNewerEvent(id, calledAt, {
      status: "canceled",
      ...organizationPlanConstants.CLEARED_PENDING,
      lastPaddleEventAt: calledAt,
    });
  }
}
