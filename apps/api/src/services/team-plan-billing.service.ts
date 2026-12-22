import type { Prisma, TeamSubscription, TeamSubscriptionUpdate } from "@automark/db";
import { repositories, runNonAtomicSequence } from "@automark/db";
import type {
  BillingInterval,
  PlanCapOverflow,
  SelfServeTeamPlanKey,
} from "@automark/shared/constants";
import {
  errors,
  findPlanCapOverflow,
  httpStatus,
  isSelfServePlan,
  planCapExceededErrors,
  planLimits,
  planRank,
} from "@automark/shared/constants";
import type { TeamPaymentMethodLinkDto, TeamPlanCheckoutResultDto } from "@automark/shared/dtos";
import { HTTPException } from "hono/http-exception";
import { teamPlan as teamPlanConstants } from "../constants/team-plan.constant.js";
import { reportError } from "../lib/error-reporting.js";
import { toPaddleHttpError } from "../lib/payments/paddle-error.js";
import {
  planPriceCatalog,
  type PlanPriceKey,
  type PlanSelection,
} from "../lib/payments/paddle-price-catalog.js";
import {
  PaddleProviderError,
  type PaddleProrationBillingMode,
  type PaddleProvider,
  type PaddleSubscriptionSummary,
} from "../lib/payments/paddle-provider.js";
import type { SendPlanDowngradeDroppedParams } from "./email.service.js";
import type { PaddleAccountService, PaddleBuyer } from "./paddle-account.service.js";
import { teamPlanService } from "./team-plan.service.js";
import type { ApplyTeamSubscriptionInput } from "./team-subscription-sync.service.js";

export interface TeamPlanBillingDeps {
  paddle: Pick<
    PaddleProvider,
    | "cancelSubscription"
    | "createCustomerPortalSession"
    | "createSubscriptionTransaction"
    | "getSubscription"
    | "isConfigured"
    | "removeScheduledChange"
    | "updateSubscription"
  >;
  paddleAccount: Pick<PaddleAccountService, "ensureCustomerAndAddress">;
  cancelTeamSubscription: (input: ApplyTeamSubscriptionInput) => Promise<void>;
  sendDowngradeDroppedEmail: (params: SendPlanDowngradeDroppedParams) => Promise<void>;
}

const PAYMENT_METHOD_PHASE = "team_plan_payment_method";
const DROPPED_DOWNGRADE_ISSUE = "Scheduled downgrade dropped: the team does not fit the plan";
const MISSING_SUBSCRIPTION_ISSUE = "Paddle holds no subscription for a cancellation that is due";

interface LiveTeamSubscription {
  subscription: TeamSubscription & {
    currentPeriodStart: Date;
    currentPeriodEnd: Date;
  };
  plan: SelfServeTeamPlanKey;
}

interface ScheduledTarget {
  plan: SelfServeTeamPlanKey | null;
  interval: BillingInterval | null;
}

interface PendingPlanChange extends ScheduledTarget {
  cancel: boolean;
  effectiveAt: Date;
}

type DueChange =
  | { kind: "none" }
  | { kind: "overflow"; targetPlan: SelfServeTeamPlanKey; current: PlanSelection }
  | { kind: "apply"; target: PlanSelection; current: PlanSelection };

function toPendingSlot(change: PendingPlanChange | null): TeamSubscriptionUpdate {
  if (change === null) {
    return teamPlanConstants.CLEARED_PENDING;
  }

  return {
    pendingPlan: change.plan,
    pendingBillingInterval: change.interval,
    pendingCancel: change.cancel,
    pendingEffectiveAt: change.effectiveAt,
  };
}

function toAppliedChange(
  target: PlanSelection,
  summary: PaddleSubscriptionSummary,
): TeamSubscriptionUpdate {
  return {
    plan: target.plan,
    billingInterval: target.interval,
    ...toPeriodSnapshot(summary),
  };
}

async function recordPaddleChange(
  id: string,
  calledAt: Date,
  data: TeamSubscriptionUpdate,
  pendingSlot: TeamSubscriptionUpdate | null,
): Promise<void> {
  const written = await repositories.teamSubscription.updateIfNoNewerEvent(id, calledAt, {
    ...data,
    ...pendingSlot,
    lastPaddleEventAt: calledAt,
  });

  if (!written && pendingSlot !== null) {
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

function toScheduledBillingMode(
  effectiveAt: Date,
  switchesCycle: boolean,
  appliedAt: Date,
): PaddleProrationBillingMode {
  return !switchesCycle && effectiveAt > appliedAt ? "do_not_bill" : "prorated_immediately";
}

function assertFitsPlan(overflow: PlanCapOverflow | null): void {
  if (overflow !== null) {
    throw new HTTPException(httpStatus.CONFLICT, {
      message: planCapExceededErrors[overflow.resource],
    });
  }
}

export class TeamPlanBillingService {
  public constructor(private readonly deps: TeamPlanBillingDeps) {}

  public async createCheckout(
    teamId: string,
    selection: PlanSelection,
    buyer: PaddleBuyer,
  ): Promise<TeamPlanCheckoutResultDto> {
    const [team, address, subscription, overflow, trialEligible] = await Promise.all([
      repositories.team.findById(teamId),
      repositories.billingAddress.findByTeam(teamId),
      repositories.teamSubscription.findByTeamId(teamId),
      this.findCapOverflow(teamId, selection.plan),
      teamPlanService.isTrialEligible(teamId),
    ]);

    if (team === null) {
      throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
    }

    if (subscription !== null && subscription.status !== "canceled") {
      throw new HTTPException(httpStatus.CONFLICT, { message: errors.CONFLICT });
    }

    assertFitsPlan(overflow);

    if (address === null) {
      throw new HTTPException(httpStatus.BAD_REQUEST, { message: errors.BILLING_ADDRESS_REQUIRED });
    }

    const priceId = await this.requirePriceId({
      ...selection,
      variant: trialEligible ? "trial" : "standard",
    });

    const account = await this.deps.paddleAccount.ensureCustomerAndAddress(buyer, team.id, address);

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

  public async changePlan(teamId: string, plan: SelfServeTeamPlanKey): Promise<void> {
    const live = await this.loadMutableSubscription(teamId);

    if (plan === live.plan) {
      throw new HTTPException(httpStatus.CONFLICT, { message: errors.CONFLICT });
    }

    const target: PlanSelection = { plan, interval: live.subscription.billingInterval };

    if (live.subscription.status === "trialing") {
      assertFitsPlan(await this.findCapOverflow(teamId, plan));

      if (planRank[plan] < planRank[live.plan]) {
        await this.applyTrialDowngrade(live, target);
        return;
      }

      await this.applyImmediateChange(live, target);
      return;
    }

    if (planRank[plan] > planRank[live.plan]) {
      await this.applyImmediateChange(live, target);
      return;
    }

    await this.scheduleChange(teamId, async (current, tx) => {
      if (planRank[plan] >= planRank[current.plan]) {
        throw new HTTPException(httpStatus.CONFLICT, { message: errors.CONFLICT });
      }

      assertFitsPlan(await this.findScheduleOverflow(teamId, plan, tx));
      return { plan, interval: null };
    });
  }

  public async changeInterval(teamId: string, interval: BillingInterval): Promise<void> {
    const live = await this.loadMutableSubscription(teamId);

    if (interval === live.subscription.billingInterval) {
      throw new HTTPException(httpStatus.CONFLICT, { message: errors.CONFLICT });
    }

    if (live.subscription.status === "trialing" || interval === "year") {
      await this.applyImmediateChange(live, { plan: live.plan, interval });
      return;
    }

    await this.scheduleChange(teamId, async (current) => {
      if (interval === current.subscription.billingInterval) {
        throw new HTTPException(httpStatus.CONFLICT, { message: errors.CONFLICT });
      }

      return { plan: null, interval };
    });
  }

  public async cancel(teamId: string): Promise<void> {
    const live = await this.loadMutableSubscription(teamId);
    const appliedAt = new Date();

    const summary = await this.callPaddle(
      () => this.deps.paddle.cancelSubscription(live.subscription.paddleSubscriptionId),
      "team_plan_cancel",
    );

    const scheduled = summary.scheduledChange;

    await recordPaddleChange(
      live.subscription.id,
      appliedAt,
      toPeriodSnapshot(summary),
      toPendingSlot({
        plan: null,
        interval: null,
        cancel: true,
        effectiveAt:
          scheduled === null ? live.subscription.currentPeriodEnd : scheduled.effectiveAt,
      }),
    );
  }

  public async clearPendingChange(teamId: string): Promise<void> {
    const live = await this.loadLiveSubscription(teamId);

    if (live.subscription.pendingEffectiveAt === null) {
      throw new HTTPException(httpStatus.CONFLICT, { message: errors.CONFLICT });
    }

    if (live.subscription.pendingCancel) {
      const appliedAt = new Date();

      const summary = await this.callPaddle(
        () => this.deps.paddle.removeScheduledChange(live.subscription.paddleSubscriptionId),
        "team_plan_clear_pending",
      );

      await recordPaddleChange(
        live.subscription.id,
        appliedAt,
        toPeriodSnapshot(summary),
        toPendingSlot(null),
      );

      return;
    }

    await repositories.teamSubscription.update(live.subscription.id, toPendingSlot(null));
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
    const horizon = new Date(Date.now() + teamPlanConstants.PENDING_CHANGE_LOOKAHEAD_MS);
    const due = await repositories.teamSubscription.listDuePendingChanges(horizon);

    for (const subscription of due) {
      try {
        await this.applyPendingChange(subscription.teamId);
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

  private async applyPendingChange(teamId: string): Promise<void> {
    const subscription = await repositories.teamSubscription.findByTeamId(teamId);

    if (subscription === null || subscription.pendingEffectiveAt === null) {
      return;
    }

    const effectiveAt = subscription.pendingEffectiveAt;

    if (subscription.pendingCancel) {
      await this.reconcileCancel(subscription, effectiveAt);
      return;
    }

    const due = await this.resolveDueChange(subscription);

    if (due.kind === "none") {
      await repositories.teamSubscription.updateIfUnchanged(
        subscription.id,
        subscription.updatedAt,
        toPendingSlot(null),
      );

      return;
    }

    if (due.kind === "overflow") {
      const dropped = await repositories.teamSubscription.updateIfUnchanged(
        subscription.id,
        subscription.updatedAt,
        toPendingSlot(null),
      );

      if (dropped) {
        await this.reportDroppedDowngrade(subscription, due.targetPlan, due.current, effectiveAt);
      }

      return;
    }

    const { target, current } = due;
    const priceId = await this.resolvePriceId({ ...target, variant: "standard" });

    const pinned = await repositories.teamSubscription.updateIfUnchanged(
      subscription.id,
      subscription.updatedAt,
      { plan: target.plan },
    );

    if (!pinned) {
      return;
    }

    const appliedAt = new Date();
    const mode = toScheduledBillingMode(
      effectiveAt,
      target.interval !== subscription.billingInterval,
      appliedAt,
    );

    let summary: PaddleSubscriptionSummary;

    try {
      summary = await this.deps.paddle.updateSubscription(subscription.paddleSubscriptionId, {
        priceId,
        prorationBillingMode: mode,
      });
    } catch (err) {
      await repositories.teamSubscription.update(subscription.id, { plan: subscription.plan });
      throw err;
    }

    const applied = await repositories.teamSubscription.updateWhilePendingFilled(
      subscription.id,
      toPendingSlot(null),
    );

    if (!applied) {
      reportError(new Error("Pending change was cleared while it was being applied"), {
        extra: {
          phase: "team_plan_pending_restore",
          teamId,
          paddleSubscriptionId: subscription.paddleSubscriptionId,
        },
      });

      await this.restorePlanAndCycle(subscription, current, mode);
      return;
    }

    await recordPaddleChange(subscription.id, appliedAt, toAppliedChange(target, summary), null);

    if (target.plan === current.plan) {
      return;
    }

    if (await this.outgrowsMemberCap(teamId, target.plan)) {
      await this.restorePlanAndCycle(subscription, current, mode);
      await this.reportDroppedDowngrade(subscription, target.plan, current, effectiveAt);
    }
  }

  private async reconcileCancel(subscription: TeamSubscription, effectiveAt: Date): Promise<void> {
    if (effectiveAt > new Date()) {
      return;
    }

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
        toPendingSlot(null),
      );
    }
  }

  private async resolveDueChange(subscription: TeamSubscription): Promise<DueChange> {
    const { pendingPlan, pendingBillingInterval } = subscription;

    if (
      subscription.status === "canceled" ||
      subscription.status === "paused" ||
      !isSelfServePlan(subscription.plan) ||
      (pendingPlan === null && pendingBillingInterval === null)
    ) {
      return { kind: "none" };
    }

    const current: PlanSelection = {
      plan: subscription.plan,
      interval: subscription.billingInterval,
    };
    const interval = pendingBillingInterval ?? subscription.billingInterval;

    if (pendingPlan === null) {
      return { kind: "apply", target: { plan: subscription.plan, interval }, current };
    }

    if (!isSelfServePlan(pendingPlan)) {
      return { kind: "none" };
    }

    if (await this.outgrowsMemberCap(subscription.teamId, pendingPlan)) {
      return { kind: "overflow", targetPlan: pendingPlan, current };
    }

    return { kind: "apply", target: { plan: pendingPlan, interval }, current };
  }

  private async reportDroppedDowngrade(
    subscription: TeamSubscription,
    plan: SelfServeTeamPlanKey,
    current: PlanSelection,
    effectiveAt: Date,
  ): Promise<void> {
    const { teamId } = subscription;

    reportError(new Error(DROPPED_DOWNGRADE_ISSUE), {
      extra: {
        phase: "team_plan_pending_drop",
        teamId,
        paddleSubscriptionId: subscription.paddleSubscriptionId,
        plan,
        currentPlan: current.plan,
      },
    });

    const [team, owner] = await Promise.all([
      repositories.team.findById(teamId),
      repositories.teamMember.findOwnerWithUser(teamId),
    ]);

    if (team === null || owner === null) {
      return;
    }

    await this.deps.sendDowngradeDroppedEmail({
      toEmail: owner.user.email,
      teamName: team.name,
      teamSlug: team.slug,
      plan,
      currentPlan: current.plan,
      effectiveAt,
    });
  }

  private async restorePlanAndCycle(
    subscription: TeamSubscription,
    current: PlanSelection,
    mode: PaddleProrationBillingMode,
  ): Promise<void> {
    const priceId = await this.resolvePriceId({ ...current, variant: "standard" });

    const restoredAt = new Date();

    const summary = await this.deps.paddle.updateSubscription(subscription.paddleSubscriptionId, {
      priceId,
      prorationBillingMode: mode,
    });

    await recordPaddleChange(subscription.id, restoredAt, toAppliedChange(current, summary), null);
  }

  private async findScheduleOverflow(
    teamId: string,
    plan: SelfServeTeamPlanKey,
    tx?: Prisma.TransactionClient,
  ): Promise<PlanCapOverflow | null> {
    const [members, invites] = await Promise.all([
      repositories.teamMember.countForTeam(teamId, tx),
      repositories.teamInvite.countUnexpiredPendingForTeam(teamId, tx),
    ]);

    return findPlanCapOverflow(plan, { members: members + invites });
  }

  private async findCapOverflow(
    teamId: string,
    plan: SelfServeTeamPlanKey,
    tx?: Prisma.TransactionClient,
  ): Promise<PlanCapOverflow | null> {
    const members = await repositories.teamMember.countForTeam(teamId, tx);

    return findPlanCapOverflow(plan, { members });
  }

  private async outgrowsMemberCap(teamId: string, plan: SelfServeTeamPlanKey): Promise<boolean> {
    const members = await repositories.teamMember.countForTeam(teamId);
    const cap = planLimits[plan].members;

    return cap !== null && members > cap;
  }

  private async loadLiveSubscription(
    teamId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<LiveTeamSubscription> {
    const subscription = await repositories.teamSubscription.findByTeamId(teamId, tx);

    if (subscription === null) {
      throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
    }

    if (
      subscription.status === "canceled" ||
      subscription.status === "paused" ||
      subscription.currentPeriodStart === null ||
      subscription.currentPeriodEnd === null ||
      !isSelfServePlan(subscription.plan)
    ) {
      throw new HTTPException(httpStatus.CONFLICT, { message: errors.CONFLICT });
    }

    return {
      subscription: {
        ...subscription,
        currentPeriodStart: subscription.currentPeriodStart,
        currentPeriodEnd: subscription.currentPeriodEnd,
      },
      plan: subscription.plan,
    };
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

  private async loadMutableSubscription(
    teamId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<LiveTeamSubscription> {
    const live = await this.loadLiveSubscription(teamId, tx);

    if (live.subscription.pendingEffectiveAt !== null) {
      throw new HTTPException(httpStatus.CONFLICT, { message: errors.PENDING_CHANGE_SCHEDULED });
    }

    return live;
  }

  private async scheduleChange(
    teamId: string,
    resolve: (
      current: LiveTeamSubscription,
      tx: Prisma.TransactionClient,
    ) => Promise<ScheduledTarget>,
  ): Promise<void> {
    await runNonAtomicSequence(async (tx) => {
      const current = await this.loadMutableSubscription(teamId, tx);
      const target = await resolve(current, tx);

      const scheduled = await repositories.teamSubscription.updateWhilePendingEmpty(
        current.subscription.id,
        toPendingSlot({
          ...target,
          cancel: false,
          effectiveAt: current.subscription.currentPeriodEnd,
        }),
        tx,
      );

      if (!scheduled) {
        throw new HTTPException(httpStatus.CONFLICT, { message: errors.PENDING_CHANGE_SCHEDULED });
      }
    });
  }

  private async applyTrialDowngrade(
    live: LiveTeamSubscription,
    target: PlanSelection,
  ): Promise<void> {
    const { id, teamId } = live.subscription;
    await repositories.teamSubscription.update(id, { plan: target.plan });

    try {
      await this.applyImmediateChange(live, target);
    } catch (err) {
      await repositories.teamSubscription.update(id, { plan: live.plan });
      throw err;
    }

    const overflow = await this.findCapOverflow(teamId, target.plan);

    if (overflow !== null) {
      await this.applyImmediateChange(live, {
        plan: live.plan,
        interval: live.subscription.billingInterval,
      });

      assertFitsPlan(overflow);
    }
  }

  private async applyImmediateChange(
    live: LiveTeamSubscription,
    target: PlanSelection,
  ): Promise<void> {
    const trialing = live.subscription.status === "trialing";
    const priceId = await this.requirePriceId({
      ...target,
      variant: trialing ? "trial" : "standard",
    });

    const appliedAt = new Date();

    const summary = await this.callPaddle(
      () =>
        this.deps.paddle.updateSubscription(live.subscription.paddleSubscriptionId, {
          priceId,
          prorationBillingMode: trialing ? "do_not_bill" : "prorated_immediately",
        }),
      "team_plan_change",
    );

    await recordPaddleChange(
      live.subscription.id,
      appliedAt,
      { ...toAppliedChange(target, summary), ...toPendingSlot(null) },
      null,
    );
  }

  private async resolvePriceId(key: PlanPriceKey): Promise<string> {
    if (!this.deps.paddle.isConfigured()) {
      throw new PaddleProviderError("unconfigured", "Paddle is not configured");
    }

    const priceId = await planPriceCatalog.getPriceId(key);

    if (priceId === undefined) {
      throw new PaddleProviderError(
        "failed",
        `Paddle holds no valid ${key.variant} ${key.interval} price for the ${key.plan} plan`,
      );
    }

    return priceId;
  }

  private async requirePriceId(key: PlanPriceKey): Promise<string> {
    return this.callPaddle(() => this.resolvePriceId(key), "team_plan_price_lookup");
  }

  private async callPaddle<T>(call: () => Promise<T>, phase: string): Promise<T> {
    try {
      return await call();
    } catch (err) {
      throw toPaddleHttpError(err, phase);
    }
  }
}
