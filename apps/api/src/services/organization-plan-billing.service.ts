import type { OrganizationSubscription, OrganizationSubscriptionUpdate } from "@huglead/db";
import { repositories } from "@huglead/db";
import { errors, httpStatus } from "@huglead/shared/constants";
import type {
  OrganizationPaymentMethodLinkDto,
  OrganizationPlanCheckoutResultDto,
} from "@huglead/shared/dtos";
import { HTTPException } from "hono/http-exception";
import { organizationPlan as organizationPlanConstants } from "../constants/organization-plan.constant.js";
import { reportError } from "../lib/error-reporting.js";
import { toPaddleHttpError } from "../lib/payments/paddle-error.js";
import { planPriceCatalog } from "../lib/payments/paddle-price-catalog.js";
import {
  PaddleProviderError,
  type PaddleProvider,
  type PaddleSubscriptionSummary,
} from "../lib/payments/paddle-provider.js";
import type { ApplyOrganizationSubscriptionInput } from "./organization-subscription-sync.service.js";
import type { PaddleAccountService, PaddleBuyer } from "./paddle-account.service.js";

export interface OrganizationPlanBillingDeps {
  paddle: Pick<
    PaddleProvider,
    | "cancelSubscription"
    | "closeUnpaidOrganizationCheckouts"
    | "createCustomerPortalSession"
    | "createSubscriptionTransaction"
    | "getSubscription"
    | "hasOpenOrganizationSubscription"
    | "isConfigured"
    | "removeScheduledChange"
  >;
  paddleAccount: Pick<PaddleAccountService, "ensureCustomerAndAddress">;
  cancelOrganizationSubscription: (input: ApplyOrganizationSubscriptionInput) => Promise<void>;
}

const PAYMENT_METHOD_PHASE = "organization_plan_payment_method";
const MISSING_SUBSCRIPTION_ISSUE = "Paddle holds no subscription for a cancellation that is due";
const MISSING_PRICE_ISSUE = "Paddle holds no price that matches the plan";

type LiveOrganizationSubscription = OrganizationSubscription & { currentPeriodEnd: Date };

async function recordPaddleChange(
  id: string,
  calledAt: Date,
  summary: PaddleSubscriptionSummary,
  pendingSlot: OrganizationSubscriptionUpdate,
): Promise<void> {
  const written = await repositories.organizationSubscription.updateIfNoNewerEvent(id, calledAt, {
    ...toPeriodSnapshot(summary),
    ...pendingSlot,
    lastPaddleEventAt: calledAt,
  });

  if (!written) {
    await repositories.organizationSubscription.update(id, pendingSlot);
  }
}

function toPeriodSnapshot(summary: PaddleSubscriptionSummary): OrganizationSubscriptionUpdate {
  const data: OrganizationSubscriptionUpdate = {};

  if (summary.currentPeriodStart !== null) {
    data.currentPeriodStart = summary.currentPeriodStart;
  }

  if (summary.currentPeriodEnd !== null) {
    data.currentPeriodEnd = summary.currentPeriodEnd;
  }

  return data;
}

export class OrganizationPlanBillingService {
  public constructor(private readonly deps: OrganizationPlanBillingDeps) {}

  public async createCheckout(
    organizationId: string,
    buyer: PaddleBuyer,
  ): Promise<OrganizationPlanCheckoutResultDto> {
    const [organization, address, subscription] = await Promise.all([
      repositories.organization.findById(organizationId),
      repositories.billingAddress.findByOrganization(organizationId),
      repositories.organizationSubscription.findByOrganizationId(organizationId),
    ]);

    if (organization === null) {
      throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
    }

    if (subscription !== null && subscription.status !== "canceled") {
      throw new HTTPException(httpStatus.CONFLICT, { message: errors.CONFLICT });
    }

    if (address === null) {
      throw new HTTPException(httpStatus.BAD_REQUEST, { message: errors.BILLING_ADDRESS_REQUIRED });
    }

    const priceId = await this.callPaddle(
      () => this.resolvePriceId(),
      "organization_plan_price_lookup",
    );
    const account = await this.deps.paddleAccount.ensureCustomerAndAddress(
      buyer,
      organization.id,
      address,
    );

    const earlierCheckout = await this.callPaddle(
      () => this.deps.paddle.closeUnpaidOrganizationCheckouts(account.customerId, organization.id),
      "organization_plan_close_checkouts",
    );

    const alreadyPaid =
      earlierCheckout === "paid" ||
      (await this.callPaddle(
        () => this.deps.paddle.hasOpenOrganizationSubscription(account.customerId, organization.id),
        "organization_plan_subscription_lookup",
      ));

    if (alreadyPaid) {
      throw new HTTPException(httpStatus.CONFLICT, { message: errors.SUBSCRIPTION_CONFIRMING });
    }

    if (earlierCheckout === "paying") {
      throw new HTTPException(httpStatus.CONFLICT, { message: errors.PAYMENT_IN_PROGRESS });
    }

    const transactionId = await this.callPaddle(
      () =>
        this.deps.paddle.createSubscriptionTransaction({
          customerId: account.customerId,
          addressId: account.addressId,
          organizationId: organization.id,
          priceId,
        }),
      "organization_plan_checkout",
    );

    return { transactionId };
  }

  public async cancel(organizationId: string): Promise<void> {
    const live = await this.loadLiveSubscription(organizationId);

    if (live.pendingCancel) {
      throw new HTTPException(httpStatus.CONFLICT, { message: errors.CONFLICT });
    }

    const calledAt = new Date();

    const summary = await this.callPaddle(
      () => this.deps.paddle.cancelSubscription(live.paddleSubscriptionId),
      "organization_plan_cancel",
    );

    await recordPaddleChange(live.id, calledAt, summary, {
      pendingCancel: true,
      pendingEffectiveAt: summary.scheduledChange?.effectiveAt ?? live.currentPeriodEnd,
    });
  }

  public async undoCancel(organizationId: string): Promise<void> {
    const live = await this.loadLiveSubscription(organizationId);

    if (!live.pendingCancel) {
      throw new HTTPException(httpStatus.CONFLICT, { message: errors.CONFLICT });
    }

    const calledAt = new Date();

    const summary = await this.callPaddle(
      () => this.deps.paddle.removeScheduledChange(live.paddleSubscriptionId),
      "organization_plan_undo_cancel",
    );

    await recordPaddleChange(live.id, calledAt, summary, organizationPlanConstants.CLEARED_PENDING);
  }

  public async getPaymentMethodLink(
    organizationId: string,
    userId: string,
  ): Promise<OrganizationPaymentMethodLinkDto> {
    if (!this.deps.paddle.isConfigured()) {
      throw new HTTPException(httpStatus.BAD_GATEWAY, {
        message: errors.PAYMENT_PROVIDER_UNAVAILABLE,
      });
    }

    const [subscriptionId, caller] = await Promise.all([
      this.loadBillableSubscriptionId(organizationId),
      repositories.user.findById(userId),
    ]);

    const callerCustomerId = caller?.paddleCustomerId ?? null;

    if (callerCustomerId === null) {
      throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
    }

    const summary = await this.callPaddle(
      () => this.deps.paddle.getSubscription(subscriptionId),
      PAYMENT_METHOD_PHASE,
    );

    if (summary === null) {
      throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
    }

    if (summary.customerId !== callerCustomerId) {
      throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
    }

    const session = await this.callPaddle(
      () => this.deps.paddle.createCustomerPortalSession(summary.customerId, [subscriptionId]),
      PAYMENT_METHOD_PHASE,
    );

    const scoped = session.subscriptions.find((entry) => entry.id === subscriptionId);

    if (scoped === undefined) {
      throw toPaddleHttpError(
        new PaddleProviderError("failed", "portal session carried no subscription link"),
        PAYMENT_METHOD_PHASE,
      );
    }

    return { url: scoped.updateSubscriptionPaymentMethod };
  }

  public async applyDuePendingChanges(): Promise<void> {
    const due = await repositories.organizationSubscription.listDuePendingChanges(new Date());

    for (const subscription of due) {
      try {
        await this.settleDueCancellation(subscription);
      } catch (err) {
        reportError(err, {
          extra: {
            phase: "organization_plan_pending_apply",
            organizationId: subscription.organizationId,
            paddleSubscriptionId: subscription.paddleSubscriptionId,
          },
        });
      }
    }
  }

  private async settleDueCancellation(subscription: OrganizationSubscription): Promise<void> {
    const summary = await this.deps.paddle.getSubscription(subscription.paddleSubscriptionId);

    if (summary === null) {
      throw new Error(MISSING_SUBSCRIPTION_ISSUE);
    }

    if (summary.status === "canceled") {
      await this.deps.cancelOrganizationSubscription({
        paddleEventId: `reconcile:${subscription.id}`,
        occurredAt: new Date(),
        paddleSubscriptionId: subscription.paddleSubscriptionId,
        customerId: summary.customerId,
        organizationId: subscription.organizationId,
        priceId: summary.priceId,
        status: "canceled",
        currentPeriodStart: summary.currentPeriodStart,
        currentPeriodEnd: summary.currentPeriodEnd,
        cancelEffectiveAt: null,
      });

      return;
    }

    if (summary.scheduledChange === null) {
      await repositories.organizationSubscription.updateIfUnchanged(
        subscription.id,
        subscription.updatedAt,
        organizationPlanConstants.CLEARED_PENDING,
      );
    }
  }

  private async loadLiveSubscription(
    organizationId: string,
  ): Promise<LiveOrganizationSubscription> {
    const subscription =
      await repositories.organizationSubscription.findByOrganizationId(organizationId);

    if (subscription === null) {
      throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
    }

    const { currentPeriodEnd, status } = subscription;

    if (status === "canceled" || status === "paused" || currentPeriodEnd === null) {
      throw new HTTPException(httpStatus.CONFLICT, { message: errors.CONFLICT });
    }

    return { ...subscription, currentPeriodEnd };
  }

  private async loadBillableSubscriptionId(organizationId: string): Promise<string> {
    const subscription =
      await repositories.organizationSubscription.findByOrganizationId(organizationId);

    if (subscription === null || subscription.status === "canceled") {
      throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
    }

    if (subscription.status === "paused") {
      throw new HTTPException(httpStatus.CONFLICT, { message: errors.CONFLICT });
    }

    return subscription.paddleSubscriptionId;
  }

  private async resolvePriceId(): Promise<string> {
    if (!this.deps.paddle.isConfigured()) {
      throw new PaddleProviderError("unconfigured", "Paddle is not configured");
    }

    const priceId = await planPriceCatalog.getCheckoutPriceId();

    if (priceId === undefined) {
      throw new PaddleProviderError("failed", MISSING_PRICE_ISSUE);
    }

    return priceId;
  }

  private async callPaddle<T>(call: () => Promise<T>, phase: string): Promise<T> {
    try {
      return await call();
    } catch (err) {
      throw toPaddleHttpError(err, phase);
    }
  }
}
