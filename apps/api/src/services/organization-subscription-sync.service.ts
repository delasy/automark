import { markHandled } from "@huglead/async-utils";
import type {
  OrganizationSubscription,
  OrganizationSubscriptionCreate,
  OrganizationSubscriptionStatus,
  OrganizationSubscriptionUpdate,
} from "@huglead/db";
import { repositories, runNonAtomicSequence } from "@huglead/db";
import {
  accessibleSubscriptionStatuses,
  hugleadPlan,
  serverAnalyticsEvents,
  storageKeys,
  time,
  type ServerAnalyticsEventName,
  type ServerAnalyticsEventProperties,
} from "@huglead/shared/constants";
import { organizationPlan as organizationPlanConstants } from "../constants/organization-plan.constant.js";
import { reportFailure } from "../engine/report-failure.js";
import { claimOnce, readClaim, releaseClaim } from "../lib/claims.js";
import { reportError } from "../lib/error-reporting.js";
import { derivedUuid } from "../lib/idempotency.js";
import { planPriceCatalog } from "../lib/payments/paddle-price-catalog.js";
import type { PaddleProvider, PaddleTransactionSummary } from "../lib/payments/paddle-provider.js";
import { capturePosthogEvent } from "../lib/posthog.js";

export interface OrganizationSubscriptionSyncDeps {
  paddle: Pick<
    PaddleProvider,
    | "cancelSubscriptionImmediately"
    | "getSubscription"
    | "listPaidTransactions"
    | "refundTransaction"
  >;
  resumePaidWork: (organizationId: string) => Promise<void>;
}

export interface ApplyOrganizationSubscriptionInput {
  paddleEventId: string;
  occurredAt: Date;
  paddleSubscriptionId: string;
  customerId: string;
  organizationId: string;
  priceId: string | null;
  status: OrganizationSubscriptionStatus;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
  cancelEffectiveAt: Date | null;
}

const SYNC_PHASE = "paddle_subscription_sync";
const UNKNOWN_PRICE_ISSUE = "Paddle subscription is on a price that does not match the plan";
const NOT_OWNER_ISSUE = "Paddle subscription customer does not own the organization it names";
const NO_ORGANIZATION_ISSUE = "Paddle subscription names no active organization";
const LIVE_ROW_ISSUE = "Organization already has a live subscription";
const OLDER_EVENT_ISSUE =
  "Paddle subscription event predates the organization's canceled subscription";
const UNSETTLED_PAYMENT_ISSUE = "Stray Paddle subscription has a payment that is not settled yet";
const MANUAL_REFUND_ISSUE = "Stray Paddle subscription needs a manual refund";
const ORPHAN_REFUND_REASON =
  "Duplicate subscription for an organization that already had one or none";

const TRANSITION_CLAIM_TTL_MS = time.ONE_DAY;

const MAX_WRITE_ATTEMPTS = 5;

type SubscriptionAnalyticsEventName = Exclude<
  ServerAnalyticsEventName,
  typeof serverAnalyticsEvents.userSignedUp
>;

const PAYING_STATUSES: ReadonlySet<OrganizationSubscriptionStatus | null> = new Set(
  accessibleSubscriptionStatuses,
);

type FirstSyncOutcome =
  | { kind: "written" }
  | { kind: "orphan"; issue: string }
  | { kind: "alreadyRecorded"; row: OrganizationSubscription }
  | { kind: "retry" };

function captureSyncIssue(message: string, input: ApplyOrganizationSubscriptionInput): void {
  reportError(new Error(message), {
    extra: {
      phase: SYNC_PHASE,
      paddleSubscriptionId: input.paddleSubscriptionId,
      customerId: input.customerId,
      organizationId: input.organizationId,
      priceId: input.priceId,
      status: input.status,
    },
  });
}

async function isPlanPriceOrReport(input: ApplyOrganizationSubscriptionInput): Promise<boolean> {
  const known = input.priceId !== null && (await planPriceCatalog.isPlanPrice(input.priceId));

  if (!known) {
    captureSyncIssue(UNKNOWN_PRICE_ISSUE, input);
  }

  return known;
}

function toSnapshot(input: ApplyOrganizationSubscriptionInput): OrganizationSubscriptionUpdate {
  const data: OrganizationSubscriptionUpdate = {
    status: input.status,
    lastPaddleEventAt: input.occurredAt,
  };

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
  initial: OrganizationSubscription,
  occurredAt: Date,
  toData: (current: OrganizationSubscription) => OrganizationSubscriptionUpdate,
): Promise<OrganizationSubscription | null> {
  let current: OrganizationSubscription | null = initial;

  for (let attempt = 0; attempt < MAX_WRITE_ATTEMPTS; attempt += 1) {
    if (current === null || isStale(current.lastPaddleEventAt, occurredAt)) {
      return null;
    }

    const written = await repositories.organizationSubscription.updateIfStatusAndEventNewer(
      current.id,
      current.status,
      occurredAt,
      toData(current),
    );

    if (written) {
      return current;
    }

    current = await repositories.organizationSubscription.findByPaddleSubscriptionId(
      current.paddleSubscriptionId,
    );
  }

  throw new Error("Paddle subscription row kept changing under the sync");
}

function toPendingMirror(
  cancelEffectiveAt: Date | null,
  pendingCancel: boolean,
): OrganizationSubscriptionUpdate {
  if (cancelEffectiveAt !== null) {
    return { pendingCancel: true, pendingEffectiveAt: cancelEffectiveAt };
  }

  if (pendingCancel) {
    return organizationPlanConstants.CLEARED_PENDING;
  }

  return {};
}

function flagManualRefundIfLate(
  input: ApplyOrganizationSubscriptionInput,
  transactionId: string | null,
): void {
  if (
    Date.now() - input.occurredAt.getTime() <
    organizationPlanConstants.ORPHAN_MANUAL_REFUND_AFTER_MS
  ) {
    return;
  }

  reportError(new Error(MANUAL_REFUND_ISSUE), {
    extra: {
      phase: SYNC_PHASE,
      paddleSubscriptionId: input.paddleSubscriptionId,
      paddleTransactionId: transactionId,
      customerId: input.customerId,
      organizationId: input.organizationId,
    },
  });
}

async function findOwnerUserId(
  organizationId: string,
  input: ApplyOrganizationSubscriptionInput,
): Promise<string | null> {
  const owner = await repositories.organizationMember.findOwnerByPaddleCustomerId(
    organizationId,
    input.customerId,
  );

  if (owner === null) {
    captureSyncIssue(NOT_OWNER_ISSUE, { ...input, organizationId });
    return null;
  }

  return owner.userId;
}

function reportTransition<E extends SubscriptionAnalyticsEventName>(
  event: E,
  input: ApplyOrganizationSubscriptionInput,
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

    const ownerUserId = await findOwnerUserId(properties.organization_id, input);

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

function reportStarted(input: ApplyOrganizationSubscriptionInput, organizationId: string): void {
  reportTransition(serverAnalyticsEvents.subscriptionStarted, input, {
    plan: hugleadPlan.KEY,
    billing_interval: hugleadPlan.INTERVAL,
    organization_id: organizationId,
    $set: { plan: hugleadPlan.KEY, subscription_status: "active" },
  });
}

function reportStatusChange(
  existing: OrganizationSubscription,
  input: ApplyOrganizationSubscriptionInput,
): void {
  if (existing.status === "trialing" && input.status === "active") {
    reportStarted(input, existing.organizationId);
    return;
  }

  if (existing.status !== "canceled" && input.status === "canceled") {
    reportTransition(serverAnalyticsEvents.subscriptionCanceled, input, {
      plan: hugleadPlan.KEY,
      billing_interval: hugleadPlan.INTERVAL,
      organization_id: existing.organizationId,
      previous_status: existing.status,
      $set: { subscription_status: "canceled" },
    });
  }
}

async function writeFirstSync(
  input: ApplyOrganizationSubscriptionInput,
  data: OrganizationSubscriptionCreate,
): Promise<FirstSyncOutcome> {
  return runNonAtomicSequence(async (tx): Promise<FirstSyncOutcome> => {
    const [organization, current] = await Promise.all([
      repositories.organization.findById(input.organizationId, tx),
      repositories.organizationSubscription.findByOrganizationId(input.organizationId, tx),
    ]);

    if (organization === null) {
      return { kind: "orphan", issue: NO_ORGANIZATION_ISSUE };
    }

    if (current === null) {
      try {
        await repositories.organizationSubscription.create(data, tx);
      } catch (err) {
        if (
          (await repositories.organizationSubscription.findByOrganizationId(
            input.organizationId,
            tx,
          )) !== null
        ) {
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
      const taken = await repositories.organizationSubscription.updateIfStatusAndEventNewer(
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
  input: ApplyOrganizationSubscriptionInput,
  data: OrganizationSubscriptionCreate,
): Promise<Exclude<FirstSyncOutcome, { kind: "retry" }>> {
  for (let attempt = 0; attempt < MAX_WRITE_ATTEMPTS; attempt += 1) {
    const outcome = await writeFirstSync(input, data);

    if (outcome.kind !== "retry") {
      return outcome;
    }
  }

  throw new Error("Organization subscription row kept changing under the first sync");
}

export class OrganizationSubscriptionSyncService {
  public constructor(private readonly deps: OrganizationSubscriptionSyncDeps) {}

  public async apply(input: ApplyOrganizationSubscriptionInput): Promise<void> {
    const recorded = await repositories.organizationSubscription.findByPaddleSubscriptionId(
      input.paddleSubscriptionId,
    );

    const existing = recorded ?? (await this.applyFirstSyncOrFindRecorded(input));

    if (existing === null) {
      return;
    }

    if (isStale(existing.lastPaddleEventAt, input.occurredAt)) {
      return;
    }

    const onPlanPrice = await isPlanPriceOrReport(input);
    const replaced = await replaceIfEventNewer(existing, input.occurredAt, (current) => ({
      ...toSnapshot(input),
      ...toPendingMirror(input.cancelEffectiveAt, current.pendingCancel),
    }));

    if (replaced !== null && onPlanPrice) {
      reportStatusChange(replaced, input);
    }

    if (replaced !== null) {
      await this.resumeIfNowPaying(replaced.organizationId, replaced.status, input.status);
    }
  }

  public async applyCancellation(input: ApplyOrganizationSubscriptionInput): Promise<void> {
    const canceled: ApplyOrganizationSubscriptionInput = {
      ...input,
      status: "canceled",
      cancelEffectiveAt: null,
    };

    const recorded = await repositories.organizationSubscription.findByPaddleSubscriptionId(
      input.paddleSubscriptionId,
    );

    const existing = recorded ?? (await this.applyFirstSyncOrFindRecorded(canceled));

    if (existing === null || isStale(existing.lastPaddleEventAt, canceled.occurredAt)) {
      return;
    }

    const onPlanPrice = await isPlanPriceOrReport(canceled);
    const replaced = await replaceIfEventNewer(existing, canceled.occurredAt, () => ({
      ...toSnapshot(canceled),
      ...organizationPlanConstants.CLEARED_PENDING,
    }));

    if (replaced !== null && onPlanPrice) {
      reportStatusChange(replaced, canceled);
    }
  }

  private async applyFirstSyncOrFindRecorded(
    input: ApplyOrganizationSubscriptionInput,
  ): Promise<OrganizationSubscription | null> {
    const { currentPeriodStart, currentPeriodEnd } = input;

    const [onPlanPrice, owner] = await Promise.all([
      isPlanPriceOrReport(input),
      repositories.organizationMember.findOwnerByPaddleCustomerId(
        input.organizationId,
        input.customerId,
      ),
    ]);

    if (!onPlanPrice) {
      if (input.status === "canceled") {
        return null;
      }

      throw new Error(UNKNOWN_PRICE_ISSUE);
    }

    if (owner === null) {
      await this.endOrphan(input, NOT_OWNER_ISSUE);
      return null;
    }

    const data = {
      organizationId: input.organizationId,
      paddleSubscriptionId: input.paddleSubscriptionId,
      plan: hugleadPlan.KEY,
      billingInterval: hugleadPlan.INTERVAL,
      status: input.status,
      currentPeriodStart,
      currentPeriodEnd,
      lastPaddleEventAt: input.occurredAt,
      pendingCancel: input.cancelEffectiveAt !== null,
      pendingEffectiveAt: input.cancelEffectiveAt,
    } satisfies OrganizationSubscriptionCreate;

    const outcome = await recordFirstSync(input, data);

    if (outcome.kind === "alreadyRecorded") {
      return outcome.row;
    }

    if (outcome.kind === "orphan") {
      await this.endOrphan(input, outcome.issue);
      return null;
    }

    if (input.status === "active") {
      reportStarted(input, input.organizationId);
    }

    await this.resumeIfNowPaying(input.organizationId, null, input.status);

    return null;
  }

  private async resumeIfNowPaying(
    organizationId: string,
    before: OrganizationSubscriptionStatus | null,
    after: OrganizationSubscriptionStatus,
  ): Promise<void> {
    if (!PAYING_STATUSES.has(before) && PAYING_STATUSES.has(after)) {
      await reportFailure("organization_resume", () => this.deps.resumePaidWork(organizationId), {
        organizationId,
      });
    }
  }

  private async endOrphan(input: ApplyOrganizationSubscriptionInput, issue: string): Promise<void> {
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
      (await claimOnce(cancelKey, organizationPlanConstants.ORPHAN_CLAIM_TTL_MS))
    ) {
      captureSyncIssue(issue, input);
      await this.cancelOrRelease(cancelKey, subscriptionId);
    }

    if (transactions !== null) {
      await this.refundOrphan(input, await transactions);
    }
  }

  private async refundOrphan(
    input: ApplyOrganizationSubscriptionInput,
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
    input: ApplyOrganizationSubscriptionInput,
    transactionId: string,
  ): Promise<void> {
    const claimKey = storageKeys.paddleOrphanRefund(transactionId);

    if (!(await claimOnce(claimKey, organizationPlanConstants.ORPHAN_CLAIM_TTL_MS))) {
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

  private async cancelOrRelease(claimKey: string, paddleSubscriptionId: string): Promise<void> {
    try {
      await this.deps.paddle.cancelSubscriptionImmediately(paddleSubscriptionId);
    } catch (err) {
      await releaseClaim(claimKey);
      throw err;
    }
  }
}
