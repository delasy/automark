import type { TeamSubscription, TeamSubscriptionUpdate } from "@huglead/db";
import { repositories } from "@huglead/db";
import { errors, httpStatus } from "@huglead/shared/constants";
import type { TeamPaymentMethodLinkDto, TeamPlanCheckoutResultDto } from "@huglead/shared/dtos";
import { HTTPException } from "hono/http-exception";
import { teamPlan as teamPlanConstants } from "../constants/team-plan.constant.js";
import { reportError } from "../lib/error-reporting.js";
import { toPaddleHttpError } from "../lib/payments/paddle-error.js";
import { planPriceCatalog } from "../lib/payments/paddle-price-catalog.js";
import {
  PaddleProviderError,
  type PaddleProvider,
  type PaddleSubscriptionSummary,
} from "../lib/payments/paddle-provider.js";
import type { PaddleAccountService, PaddleBuyer } from "./paddle-account.service.js";
import type { ApplyTeamSubscriptionInput } from "./team-subscription-sync.service.js";

export interface TeamPlanBillingDeps {
  paddle: Pick<
    PaddleProvider,
    | "cancelSubscription"
    | "closeUnpaidTeamCheckouts"
    | "createCustomerPortalSession"
    | "createSubscriptionTransaction"
    | "getSubscription"
    | "hasOpenTeamSubscription"
    | "isConfigured"
    | "removeScheduledChange"
  >;
  paddleAccount: Pick<PaddleAccountService, "ensureCustomerAndAddress">;
  cancelTeamSubscription: (input: ApplyTeamSubscriptionInput) => Promise<void>;
}

const PAYMENT_METHOD_PHASE = "team_plan_payment_method";
const MISSING_SUBSCRIPTION_ISSUE = "Paddle holds no subscription for a cancellation that is due";
const MISSING_PRICE_ISSUE = "Paddle holds no price that matches the plan";

type LiveTeamSubscription = TeamSubscription & { currentPeriodEnd: Date };

async function recordPaddleChange(
  id: string,
  calledAt: Date,
  summary: PaddleSubscriptionSummary,
  pendingSlot: TeamSubscriptionUpdate,
): Promise<void> {
  const written = await repositories.teamSubscription.updateIfNoNewerEvent(id, calledAt, {
    ...toPeriodSnapshot(summary),
    ...pendingSlot,
    lastPaddleEventAt: calledAt,
  });

  if (!written) {
    await repositories.teamSubscription.update(id, pendingSlot);
  }
}

function toPeriodSnapshot(summary: PaddleSubscriptionSummary): TeamSubscriptionUpdate {
  const data: TeamSubscriptionUpdate = {};

  if (summary.currentPeriodStart !== null) {
    data.currentPeriodStart = summary.currentPeriodStart;
  }

  if (summary.currentPeriodEnd !== null) {
    data.currentPeriodEnd = summary.currentPeriodEnd;
  }

  return data;
}

export class TeamPlanBillingService {
  public constructor(private readonly deps: TeamPlanBillingDeps) {}

  public async createCheckout(
    teamId: string,
    buyer: PaddleBuyer,
  ): Promise<TeamPlanCheckoutResultDto> {
    const [team, address, subscription] = await Promise.all([
      repositories.team.findById(teamId),
      repositories.billingAddress.findByTeam(teamId),
      repositories.teamSubscription.findByTeamId(teamId),
    ]);

    if (team === null) {
      throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
    }

    if (subscription !== null && subscription.status !== "canceled") {
      throw new HTTPException(httpStatus.CONFLICT, { message: errors.CONFLICT });
    }

    if (address === null) {
      throw new HTTPException(httpStatus.BAD_REQUEST, { message: errors.BILLING_ADDRESS_REQUIRED });
    }

    const priceId = await this.callPaddle(() => this.resolvePriceId(), "team_plan_price_lookup");
    const account = await this.deps.paddleAccount.ensureCustomerAndAddress(buyer, team.id, address);

    const earlierCheckout = await this.callPaddle(
      () => this.deps.paddle.closeUnpaidTeamCheckouts(account.customerId, team.id),
      "team_plan_close_checkouts",
    );

    const alreadyPaid =
      earlierCheckout === "paid" ||
      (await this.callPaddle(
        () => this.deps.paddle.hasOpenTeamSubscription(account.customerId, team.id),
        "team_plan_subscription_lookup",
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
          teamId: team.id,
          priceId,
        }),
      "team_plan_checkout",
    );

    return { transactionId };
  }

  public async cancel(teamId: string): Promise<void> {
    const live = await this.loadLiveSubscription(teamId);

    if (live.pendingCancel) {
      throw new HTTPException(httpStatus.CONFLICT, { message: errors.CONFLICT });
    }

    const calledAt = new Date();

    const summary = await this.callPaddle(
      () => this.deps.paddle.cancelSubscription(live.paddleSubscriptionId),
      "team_plan_cancel",
    );

    await recordPaddleChange(live.id, calledAt, summary, {
      pendingCancel: true,
      pendingEffectiveAt: summary.scheduledChange?.effectiveAt ?? live.currentPeriodEnd,
    });
  }

  public async undoCancel(teamId: string): Promise<void> {
    const live = await this.loadLiveSubscription(teamId);

    if (!live.pendingCancel) {
      throw new HTTPException(httpStatus.CONFLICT, { message: errors.CONFLICT });
    }

    const calledAt = new Date();

    const summary = await this.callPaddle(
      () => this.deps.paddle.removeScheduledChange(live.paddleSubscriptionId),
      "team_plan_undo_cancel",
    );

    await recordPaddleChange(live.id, calledAt, summary, teamPlanConstants.CLEARED_PENDING);
  }

  public async getPaymentMethodLink(
    teamId: string,
    userId: string,
  ): Promise<TeamPaymentMethodLinkDto> {
    if (!this.deps.paddle.isConfigured()) {
      throw new HTTPException(httpStatus.BAD_GATEWAY, {
        message: errors.PAYMENT_PROVIDER_UNAVAILABLE,
      });
    }

    const [subscriptionId, caller] = await Promise.all([
      this.loadBillableSubscriptionId(teamId),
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
    const due = await repositories.teamSubscription.listDuePendingChanges(new Date());

    for (const subscription of due) {
      try {
        await this.settleDueCancellation(subscription);
      } catch (err) {
        reportError(err, {
          extra: {
            phase: "team_plan_pending_apply",
            teamId: subscription.teamId,
            paddleSubscriptionId: subscription.paddleSubscriptionId,
          },
        });
      }
    }
  }

  private async settleDueCancellation(subscription: TeamSubscription): Promise<void> {
    const summary = await this.deps.paddle.getSubscription(subscription.paddleSubscriptionId);

    if (summary === null) {
      throw new Error(MISSING_SUBSCRIPTION_ISSUE);
    }

    if (summary.status === "canceled") {
      await this.deps.cancelTeamSubscription({
        paddleEventId: `reconcile:${subscription.id}`,
        occurredAt: new Date(),
        paddleSubscriptionId: subscription.paddleSubscriptionId,
        customerId: summary.customerId,
        teamId: subscription.teamId,
        priceId: summary.priceId,
        status: "canceled",
        currentPeriodStart: summary.currentPeriodStart,
        currentPeriodEnd: summary.currentPeriodEnd,
        cancelEffectiveAt: null,
      });

      return;
    }

    if (summary.scheduledChange === null) {
      await repositories.teamSubscription.updateIfUnchanged(
        subscription.id,
        subscription.updatedAt,
        teamPlanConstants.CLEARED_PENDING,
      );
    }
  }

  private async loadLiveSubscription(teamId: string): Promise<LiveTeamSubscription> {
    const subscription = await repositories.teamSubscription.findByTeamId(teamId);

    if (subscription === null) {
      throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
    }

    const { currentPeriodEnd, status } = subscription;

    if (status === "canceled" || status === "paused" || currentPeriodEnd === null) {
      throw new HTTPException(httpStatus.CONFLICT, { message: errors.CONFLICT });
    }

    return { ...subscription, currentPeriodEnd };
  }

  private async loadBillableSubscriptionId(teamId: string): Promise<string> {
    const subscription = await repositories.teamSubscription.findByTeamId(teamId);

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
