import { markHandled } from "@automark/async-utils";
import type {
  TeamSubscription,
  TeamSubscriptionCreate,
  TeamSubscriptionStatus,
  TeamSubscriptionUpdate,
} from "@automark/db";
import { repositories, runNonAtomicSequence } from "@automark/db";
import {
  serverAnalyticsEvents,
  storageKeys,
  time,
  type ServerAnalyticsEventName,
  type ServerAnalyticsEventProperties,
} from "@automark/shared/constants";
import { teamPlan as teamPlanConstants } from "../constants/team-plan.constant.js";
import { claimOnce, readClaim, releaseClaim } from "../lib/claims.js";
import { reportError } from "../lib/error-reporting.js";
import { derivedUuid } from "../lib/idempotency.js";
import { planPriceCatalog, type PlanSelection } from "../lib/payments/paddle-price-catalog.js";
import type { PaddleProvider, PaddleTransactionSummary } from "../lib/payments/paddle-provider.js";
import { capturePosthogEvent } from "../lib/posthog.js";

export interface TeamSubscriptionSyncDeps {
  paddle: Pick<
    PaddleProvider,
    | "activateSubscription"
    | "cancelSubscriptionImmediately"
    | "getSubscription"
    | "listPaidTransactions"
    | "refundTransaction"
  >;
}

export interface ApplyTeamSubscriptionInput {
  paddleEventId: string;
  occurredAt: Date;
  paddleSubscriptionId: string;
  customerId: string;
  teamId: string;
  priceId: string | null;
  status: TeamSubscriptionStatus;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
  cancelEffectiveAt: Date | null;
}

const SYNC_PHASE = "paddle_subscription_sync";
const TRIAL_END_PHASE = "paddle_repeat_trial_end";
const UNMAPPED_PRICE_ISSUE = "Paddle subscription price maps to no configured plan";
const NOT_OWNER_ISSUE = "Paddle subscription customer does not own the team it names";
const REPEAT_TRIAL_ISSUE = "Paddle subscription trials for an owner who already used their trial";
const NO_TEAM_ISSUE = "Paddle subscription names no active team";
const LIVE_ROW_ISSUE = "Team already has a live subscription";
const OLDER_EVENT_ISSUE = "Paddle subscription event predates the team's canceled subscription";
const UNSETTLED_PAYMENT_ISSUE = "Stray Paddle subscription has a payment that is not settled yet";
const MANUAL_REFUND_ISSUE = "Stray Paddle subscription needs a manual refund";
const ORPHAN_REFUND_REASON = "Duplicate subscription for a team that already had one or none";

const TRANSITION_CLAIM_TTL_MS = time.ONE_DAY;

const MAX_WRITE_ATTEMPTS = 5;

type SubscriptionAnalyticsEventName = Exclude<
  ServerAnalyticsEventName,
  typeof serverAnalyticsEvents.userSignedUp
>;

type FirstSyncOutcome =
  | { kind: "written" }
  | { kind: "orphan"; issue: string }
  | { kind: "alreadyRecorded"; row: TeamSubscription }
  | { kind: "retry" };

function captureSyncIssue(message: string, input: ApplyTeamSubscriptionInput): void {
  reportError(new Error(message), {
    extra: {
      phase: SYNC_PHASE,
      paddleSubscriptionId: input.paddleSubscriptionId,
      customerId: input.customerId,
      teamId: input.teamId,
      priceId: input.priceId,
      status: input.status,
    },
  });
}

function trialStartedAt(input: ApplyTeamSubscriptionInput): Date {
  return input.currentPeriodStart ?? input.occurredAt;
}

async function resolveSelection(priceId: string | null): Promise<PlanSelection | null> {
  if (priceId === null) {
    return null;
  }

  return (await planPriceCatalog.getPlanSelectionForPriceId(priceId)) ?? null;
}

async function resolveSelectionOrReport(
  input: ApplyTeamSubscriptionInput,
): Promise<PlanSelection | null> {
  const selection = await resolveSelection(input.priceId);

  if (selection === null) {
    captureSyncIssue(UNMAPPED_PRICE_ISSUE, input);
  }

  return selection;
}

function toSnapshot(
  input: ApplyTeamSubscriptionInput,
  selection: PlanSelection | null,
): TeamSubscriptionUpdate {
  const data: TeamSubscriptionUpdate = {
    status: input.status,
    lastPaddleEventAt: input.occurredAt,
  };

  if (selection !== null) {
    data.plan = selection.plan;
    data.billingInterval = selection.interval;
  }

  if (input.currentPeriodStart !== null) {
    data.currentPeriodStart = input.currentPeriodStart;
  }

  if (input.currentPeriodEnd !== null) {
    data.currentPeriodEnd = input.currentPeriodEnd;
  }

  return data;
}

function isStale(lastPaddleEventAt: Date | null, occurredAt: Date): boolean {
  return lastPaddleEventAt !== null && occurredAt <= lastPaddleEventAt;
}

async function replaceIfEventNewer(
  initial: TeamSubscription,
  occurredAt: Date,
  toData: (current: TeamSubscription) => TeamSubscriptionUpdate,
): Promise<TeamSubscription | null> {
  let current: TeamSubscription | null = initial;

  for (let attempt = 0; attempt < MAX_WRITE_ATTEMPTS; attempt += 1) {
    if (current === null || isStale(current.lastPaddleEventAt, occurredAt)) {
      return null;
    }

    const written = await repositories.teamSubscription.updateIfStatusAndEventNewer(
      current.id,
      current.status,
      occurredAt,
      toData(current),
    );

    if (written) {
      return current;
    }

    current = await repositories.teamSubscription.findByPaddleSubscriptionId(
      current.paddleSubscriptionId,
    );
  }

  throw new Error("Paddle subscription row kept changing under the sync");
}

function toPendingMirror(
  cancelEffectiveAt: Date | null,
  pendingCancel: boolean,
): TeamSubscriptionUpdate {
  if (cancelEffectiveAt !== null) {
    return {
      ...teamPlanConstants.CLEARED_PENDING,
      pendingCancel: true,
      pendingEffectiveAt: cancelEffectiveAt,
    };
  }

  if (pendingCancel) {
    return teamPlanConstants.CLEARED_PENDING;
  }

  return {};
}

function flagManualRefundIfLate(
  input: ApplyTeamSubscriptionInput,
  transactionId: string | null,
): void {
  if (Date.now() - input.occurredAt.getTime() < teamPlanConstants.ORPHAN_MANUAL_REFUND_AFTER_MS) {
    return;
  }

  reportError(new Error(MANUAL_REFUND_ISSUE), {
    extra: {
      phase: SYNC_PHASE,
      paddleSubscriptionId: input.paddleSubscriptionId,
      paddleTransactionId: transactionId,
      customerId: input.customerId,
      teamId: input.teamId,
    },
  });
}

async function findOwnerUserId(
  teamId: string,
  input: ApplyTeamSubscriptionInput,
): Promise<string | null> {
  const owner = await repositories.teamMember.findOwnerByPaddleCustomerId(teamId, input.customerId);

  if (owner === null) {
    captureSyncIssue(NOT_OWNER_ISSUE, { ...input, teamId });
    return null;
  }

  return owner.userId;
}

function reportTransition<E extends SubscriptionAnalyticsEventName>(
  event: E,
  input: ApplyTeamSubscriptionInput,
  properties: ServerAnalyticsEventProperties[E],
): void {
  capturePosthogEvent(event, async () => {
    const claimed = await claimOnce(
      storageKeys.posthogSubscriptionEvent(event, input.paddleSubscriptionId),
      TRANSITION_CLAIM_TTL_MS,
    );

    if (!claimed) {
      return null;
    }

    const ownerUserId = await findOwnerUserId(properties.team_id, input);

    if (ownerUserId === null) {
      return null;
    }

    return {
      distinctId: ownerUserId,
      uuid: derivedUuid(event, input.paddleEventId),
      timestamp: input.occurredAt,
      properties,
    };
  });
}

function reportStatusChange(
  existing: TeamSubscription,
  input: ApplyTeamSubscriptionInput,
  selection: PlanSelection | null,
): void {
  if (selection === null) {
    return;
  }

  const { plan, interval } = selection;
  const teamId = existing.teamId;

  if (existing.status === "trialing" && input.status === "active") {
    reportTransition(serverAnalyticsEvents.trialConverted, input, {
      plan,
      billing_interval: interval,
      team_id: teamId,
      $set: { plan, subscription_status: "active" },
    });
    return;
  }

  if (existing.status !== "canceled" && input.status === "canceled") {
    reportTransition(serverAnalyticsEvents.subscriptionCanceled, input, {
      plan,
      billing_interval: interval,
      team_id: teamId,
      previous_status: existing.status,
      $set: { subscription_status: "canceled" },
    });
  }
}

async function writeFirstSync(
  input: ApplyTeamSubscriptionInput,
  data: TeamSubscriptionCreate,
): Promise<FirstSyncOutcome> {
  return runNonAtomicSequence(async (tx): Promise<FirstSyncOutcome> => {
    const [team, current] = await Promise.all([
      repositories.team.findById(input.teamId, tx),
      repositories.teamSubscription.findByTeamId(input.teamId, tx),
    ]);

    if (team === null) {
      return { kind: "orphan", issue: NO_TEAM_ISSUE };
    }

    if (current === null) {
      try {
        await repositories.teamSubscription.create(data, tx);
      } catch (err) {
        if ((await repositories.teamSubscription.findByTeamId(input.teamId, tx)) !== null) {
          return { kind: "retry" };
        }

        throw err;
      }
    } else if (current.paddleSubscriptionId === input.paddleSubscriptionId) {
      return { kind: "alreadyRecorded", row: current };
    } else if (current.status !== "canceled") {
      return { kind: "orphan", issue: LIVE_ROW_ISSUE };
    } else if (isStale(current.lastPaddleEventAt, input.occurredAt)) {
      return { kind: "orphan", issue: OLDER_EVENT_ISSUE };
    } else {
      const taken = await repositories.teamSubscription.updateIfStatusAndEventNewer(
        current.id,
        "canceled",
        input.occurredAt,
        data,
        tx,
      );

      if (!taken) {
        return { kind: "retry" };
      }
    }

    return { kind: "written" };
  });
}

async function recordFirstSync(
  input: ApplyTeamSubscriptionInput,
  data: TeamSubscriptionCreate,
): Promise<Exclude<FirstSyncOutcome, { kind: "retry" }>> {
  for (let attempt = 0; attempt < MAX_WRITE_ATTEMPTS; attempt += 1) {
    const outcome = await writeFirstSync(input, data);

    if (outcome.kind !== "retry") {
      return outcome;
    }
  }

  throw new Error("Team subscription row kept changing under the first sync");
}

export class TeamSubscriptionSyncService {
  public constructor(private readonly deps: TeamSubscriptionSyncDeps) {}

  public async apply(input: ApplyTeamSubscriptionInput): Promise<void> {
    const recorded = await repositories.teamSubscription.findByPaddleSubscriptionId(
      input.paddleSubscriptionId,
    );

    const existing = recorded ?? (await this.applyFirstSyncOrFindRecorded(input));

    if (existing === null) {
      return;
    }

    if (existing.status === "trialing" && input.status === "trialing") {
      await this.endTrialIfRepeat(existing, input);
    }

    if (isStale(existing.lastPaddleEventAt, input.occurredAt)) {
      return;
    }

    const selection = await resolveSelectionOrReport(input);
    const replaced = await replaceIfEventNewer(existing, input.occurredAt, (current) => ({
      ...toSnapshot(input, selection),
      ...toPendingMirror(input.cancelEffectiveAt, current.pendingCancel),
    }));

    if (replaced !== null) {
      reportStatusChange(replaced, input, selection);
    }
  }

  public async applyCancellation(input: ApplyTeamSubscriptionInput): Promise<void> {
    const canceled: ApplyTeamSubscriptionInput = {
      ...input,
      status: "canceled",
      cancelEffectiveAt: null,
    };

    const recorded = await repositories.teamSubscription.findByPaddleSubscriptionId(
      input.paddleSubscriptionId,
    );

    const existing = recorded ?? (await this.applyFirstSyncOrFindRecorded(canceled));

    if (existing === null || isStale(existing.lastPaddleEventAt, canceled.occurredAt)) {
      return;
    }

    const selection = await resolveSelectionOrReport(canceled);
    const replaced = await replaceIfEventNewer(existing, canceled.occurredAt, () => ({
      ...toSnapshot(canceled, selection),
      ...teamPlanConstants.CLEARED_PENDING,
    }));

    if (replaced !== null) {
      reportStatusChange(replaced, canceled, selection);
    }
  }

  private async applyFirstSyncOrFindRecorded(
    input: ApplyTeamSubscriptionInput,
  ): Promise<TeamSubscription | null> {
    const { currentPeriodStart, currentPeriodEnd } = input;

    const [selection, owner] = await Promise.all([
      resolveSelection(input.priceId),
      repositories.teamMember.findOwnerByPaddleCustomerId(input.teamId, input.customerId),
    ]);

    const repeatTrial =
      input.status === "trialing" &&
      owner !== null &&
      !(await repositories.user.markTrialUsed(owner.userId, trialStartedAt(input)));

    if (selection === null) {
      captureSyncIssue(UNMAPPED_PRICE_ISSUE, input);

      if (input.status === "canceled") {
        return null;
      }

      throw new Error(UNMAPPED_PRICE_ISSUE);
    }

    if (owner === null) {
      await this.endOrphan(input, NOT_OWNER_ISSUE);
      return null;
    }

    const { plan, interval } = selection;

    const data = {
      teamId: input.teamId,
      paddleSubscriptionId: input.paddleSubscriptionId,
      plan,
      billingInterval: interval,
      status: input.status,
      currentPeriodStart,
      currentPeriodEnd,
      lastPaddleEventAt: input.occurredAt,
      ...teamPlanConstants.CLEARED_PENDING,
      pendingCancel: input.cancelEffectiveAt !== null,
      pendingEffectiveAt: input.cancelEffectiveAt,
    } satisfies TeamSubscriptionCreate;

    const outcome = await recordFirstSync(input, data);

    if (outcome.kind === "alreadyRecorded") {
      return outcome.row;
    }

    if (outcome.kind === "orphan") {
      await this.endOrphan(input, outcome.issue);
      return null;
    }

    if (input.status === "trialing") {
      reportTransition(serverAnalyticsEvents.trialStarted, input, {
        plan,
        billing_interval: interval,
        team_id: input.teamId,
        $set: { plan, subscription_status: "trialing" },
      });
    } else if (input.status === "active") {
      reportTransition(serverAnalyticsEvents.subscriptionStarted, input, {
        plan,
        billing_interval: interval,
        team_id: input.teamId,
        $set: { plan, subscription_status: "active" },
      });
    }

    if (repeatTrial) {
      await this.endRepeatTrial(input);
    }

    return null;
  }

  private async endOrphan(input: ApplyTeamSubscriptionInput, issue: string): Promise<void> {
    const subscriptionId = input.paddleSubscriptionId;
    const cancelKey = storageKeys.paddleOrphanCancel(subscriptionId);
    const [live, heldCancel] = await Promise.all([
      this.deps.paddle.getSubscription(subscriptionId),
      readClaim(cancelKey),
    ]);

    if (live === null || live.status === "canceled") {
      if (heldCancel !== null) {
        await this.refundOrphan(input, await this.deps.paddle.listPaidTransactions(subscriptionId));
      }

      return;
    }

    const transactions =
      live.status === "trialing"
        ? null
        : markHandled(this.deps.paddle.listPaidTransactions(subscriptionId));

    if (
      heldCancel === null &&
      (await claimOnce(cancelKey, teamPlanConstants.ORPHAN_CLAIM_TTL_MS))
    ) {
      captureSyncIssue(issue, input);
      await this.cancelOrRelease(cancelKey, subscriptionId);
    }

    if (transactions !== null) {
      await this.refundOrphan(input, await transactions);
    }
  }

  private async refundOrphan(
    input: ApplyTeamSubscriptionInput,
    transactions: readonly PaddleTransactionSummary[],
  ): Promise<void> {
    const charged = transactions.filter((transaction) => transaction.charged);
    const refunds = await Promise.allSettled(
      charged
        .filter((transaction) => transaction.status === "completed")
        .map((transaction) => this.refundOnce(input, transaction.id)),
    );

    for (const refund of refunds) {
      if (refund.status === "rejected") {
        throw refund.reason;
      }
    }

    if (charged.some((transaction) => transaction.status !== "completed")) {
      flagManualRefundIfLate(input, null);
      throw new Error(UNSETTLED_PAYMENT_ISSUE);
    }
  }

  private async refundOnce(
    input: ApplyTeamSubscriptionInput,
    transactionId: string,
  ): Promise<void> {
    const claimKey = storageKeys.paddleOrphanRefund(transactionId);

    if (!(await claimOnce(claimKey, teamPlanConstants.ORPHAN_CLAIM_TTL_MS))) {
      return;
    }

    try {
      await this.deps.paddle.refundTransaction(transactionId, ORPHAN_REFUND_REASON);
    } catch (err) {
      await releaseClaim(claimKey);
      flagManualRefundIfLate(input, transactionId);
      throw err;
    }
  }

  private async endTrialIfRepeat(
    existing: TeamSubscription,
    input: ApplyTeamSubscriptionInput,
  ): Promise<void> {
    const startedAt = input.currentPeriodStart ?? existing.currentPeriodStart;

    if (startedAt === null) {
      return;
    }

    const owner = await repositories.teamMember.findOwnerByPaddleCustomerId(
      existing.teamId,
      input.customerId,
    );

    if (owner === null) {
      return;
    }

    if (await repositories.user.usedTrialBefore(owner.userId, startedAt)) {
      await this.endRepeatTrial(input);
    }
  }

  private async endRepeatTrial(input: ApplyTeamSubscriptionInput): Promise<void> {
    const claimKey = storageKeys.paddleTrialEnd(input.paddleSubscriptionId);

    if (!(await claimOnce(claimKey, TRANSITION_CLAIM_TTL_MS))) {
      return;
    }

    captureSyncIssue(REPEAT_TRIAL_ISSUE, input);

    try {
      await this.deps.paddle.activateSubscription(input.paddleSubscriptionId);
    } catch (err) {
      reportError(err, {
        extra: {
          phase: TRIAL_END_PHASE,
          paddleSubscriptionId: input.paddleSubscriptionId,
          teamId: input.teamId,
        },
      });

      await this.cancelOrRelease(claimKey, input.paddleSubscriptionId);
    }
  }

  private async cancelOrRelease(claimKey: string, paddleSubscriptionId: string): Promise<void> {
    try {
      await this.deps.paddle.cancelSubscriptionImmediately(paddleSubscriptionId);
    } catch (err) {
      await releaseClaim(claimKey);
      throw err;
    }
  }
}
