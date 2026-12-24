import type {
  BillingInterval,
  PlanCapOverflow,
  PlanCapResource,
  PlanUsage,
  SelfServeTeamPlanKey,
  TeamPlanKey,
} from "@huglead/shared/constants";
import {
  emails,
  errors,
  findPlanCapOverflow,
  httpStatus,
  isSelfServePlan,
  planLabels,
  planLimits,
  planRank,
} from "@huglead/shared/constants";
import type { SelfServePlanPricesDto, TeamPlanDto, TeamPlanPriceDto } from "@huglead/shared/dtos";
import { ApiError, getErrorMessage } from "../../../../lib/api-response";
import { failedLabel } from "../../../../lib/async-labels";
import {
  annualSavingsLabel,
  billingIntervalAdjectives,
  billingIntervalAdverbs,
  billingIntervalLabels,
  formatPlanCyclePrice,
  formatPlanPrice,
  recommendedPlan,
  resolveIntervalPrice,
} from "../../../../lib/plan-display.util";
import {
  formatBillingDate,
  formatPlanCap,
  getPlanCapExceededResource,
} from "../../../../lib/plan-limit.util";

export function resolveSelfServePlanPrice(
  plan: SelfServeTeamPlanKey,
  prices: SelfServePlanPricesDto,
  interval: BillingInterval,
): TeamPlanPriceDto | null {
  return resolveIntervalPrice(prices[plan], interval);
}

export function resolvePlanPrice(
  plan: TeamPlanKey,
  prices: SelfServePlanPricesDto,
  interval: BillingInterval,
): TeamPlanPriceDto | null {
  if (isSelfServePlan(plan)) {
    return resolveSelfServePlanPrice(plan, prices, interval);
  }

  return null;
}

export type PlanCheckoutOffer = "immediate" | "trial";

export function getPlanCheckoutOffer(trialEligible: boolean): PlanCheckoutOffer {
  return trialEligible ? "trial" : "immediate";
}

export interface PlanOfferCopy {
  intro: string;
  selectionLabel: string;
}

export const planOfferCopy: Readonly<Record<PlanCheckoutOffer, PlanOfferCopy>> = {
  immediate: {
    intro:
      "Each owner gets one 7-day trial, and this team's owner has used it. The plan you choose " +
      "is billed today.",
    selectionLabel: "Subscribe",
  },
  trial: {
    intro: "Each plan is free for 7 days. A card is required; nothing is charged today.",
    selectionLabel: "Start 7-day trial",
  },
};

export function formatPlanOfferLine(
  offer: PlanCheckoutOffer,
  plan: TeamPlanKey,
  price: TeamPlanPriceDto,
  interval: BillingInterval,
): string {
  const cyclePrice = formatPlanCyclePrice(plan, price, interval);

  return offer === "trial"
    ? `Free for 7 days, then ${cyclePrice}.`
    : `${cyclePrice}, billed today.`;
}

export function getCheckoutTerms(offer: PlanCheckoutOffer, interval: BillingInterval): string {
  const renews = billingIntervalAdverbs[interval];

  return offer === "trial"
    ? "A card is required; nothing is charged today. Unless you cancel before the trial ends, " +
        `the plan renews ${renews} at the flat team price above, plus tax.`
    : "This team's owner has used their 7-day trial, so the plan is billed today, plus tax. It " +
        `renews ${renews} at the flat team price above until you cancel.`;
}

export function getPlanUsage(plan: TeamPlanDto): PlanUsage {
  return { members: plan.memberCount };
}

function describeOverflow(plan: TeamPlanKey, overflow: PlanCapOverflow): string {
  return (
    `Unavailable: this team has ${formatPlanCap(overflow.resource, overflow.count)}, and ` +
    `${planLabels[plan]} allows ${formatPlanCap(overflow.resource, overflow.cap)}.`
  );
}

export function getPlanFitHint(plan: TeamPlanKey, usage: PlanUsage): string | null {
  const overflow = findPlanCapOverflow(plan, usage);
  return overflow === null ? null : describeOverflow(plan, overflow);
}

interface PlanCheckoutFit {
  buyable: boolean;
  hint: string | null;
  plan: SelfServeTeamPlanKey;
  price: TeamPlanPriceDto | null;
}

export interface PlanCheckoutRowState extends PlanCheckoutFit {
  primary: boolean;
  recommended: boolean;
}

function findCheapestBuyablePlan(
  fits: ReadonlyArray<PlanCheckoutFit>,
): SelfServeTeamPlanKey | null {
  const priced = fits.flatMap((fit) =>
    fit.buyable && fit.price !== null ? [{ amount: fit.price.amount, plan: fit.plan }] : [],
  );

  return priced.toSorted((left, right) => left.amount - right.amount).at(0)?.plan ?? null;
}

function findPrimaryPlan(fits: ReadonlyArray<PlanCheckoutFit>): SelfServeTeamPlanKey | null {
  const recommended = fits.find((fit) => fit.buyable && fit.plan === recommendedPlan);

  return recommended?.plan ?? findCheapestBuyablePlan(fits);
}

export function getPlanCheckoutRows(
  plans: ReadonlyArray<SelfServeTeamPlanKey>,
  prices: SelfServePlanPricesDto,
  interval: BillingInterval,
  usage: PlanUsage,
): ReadonlyArray<PlanCheckoutRowState> {
  const fits = plans.map((plan): PlanCheckoutFit => {
    const hint = getPlanFitHint(plan, usage);
    const price = resolveSelfServePlanPrice(plan, prices, interval);

    return { buyable: hint === null && price !== null, hint, plan, price };
  });
  const primaryPlan = findPrimaryPlan(fits);

  return fits.map((fit) => ({
    ...fit,
    primary: fit.plan === primaryPlan,
    recommended: fit.plan === recommendedPlan && fit.plan === primaryPlan,
  }));
}

function describeInviteOverflow(plan: TeamPlanKey, cap: number): string {
  return (
    `Unavailable: this team's members and pending invites add up to more than ` +
    `${planLabels[plan]} allows (${formatPlanCap("members", cap)}). Revoke a pending invite first.`
  );
}

const GROWN_PAST_CAP_SUBJECTS: Readonly<Record<PlanCapResource, string>> = {
  members: "this team now has more members",
};

function describeGrownPastCap(plan: TeamPlanKey, resource: PlanCapResource, cap: number): string {
  return (
    `Unavailable: ${GROWN_PAST_CAP_SUBJECTS[resource]} than ${planLabels[plan]} allows ` +
    `(${formatPlanCap(resource, cap)}).`
  );
}

type PlanCapMemberBasis = "members" | "membersAndInvites";

function getPlanCapErrorMessage(
  err: unknown,
  plan: TeamPlanKey,
  usage: PlanUsage,
  memberBasis: PlanCapMemberBasis,
): string | null {
  const resource = getPlanCapExceededResource(err);

  if (resource === null) {
    return null;
  }

  const cap = planLimits[plan][resource];

  if (cap === null) {
    return `This team doesn't fit ${planLabels[plan]}.`;
  }

  const count = usage[resource];

  if (count > cap) {
    return describeOverflow(plan, { cap, count, resource });
  }

  return memberBasis === "membersAndInvites" && resource === "members"
    ? describeInviteOverflow(plan, cap)
    : describeGrownPastCap(plan, resource, cap);
}

const CHECKOUT_STATUS_MESSAGES: Readonly<Record<number, string>> = {
  [httpStatus.BAD_REQUEST]: "That plan can't be bought right now. Refresh the page and try again.",
  [httpStatus.FORBIDDEN]: "Only the team owner can change the plan.",
  [httpStatus.NOT_FOUND]: "This team no longer exists.",
  [httpStatus.CONFLICT]: "This team already has a subscription.",
  [httpStatus.TOO_MANY_REQUESTS]: "Too many attempts. Wait a moment and try again.",
  [httpStatus.BAD_GATEWAY]: "Checkout is unavailable right now. Try again in a moment.",
};

export function getPlanCheckoutErrorMessage(
  err: unknown,
  plan: TeamPlanKey,
  usage: PlanUsage,
): string {
  return (
    getPlanCapErrorMessage(err, plan, usage, "members") ??
    getErrorMessage(err, "Failed to start checkout", CHECKOUT_STATUS_MESSAGES)
  );
}

const PLAN_SELECTION_STATUS_MESSAGES: Readonly<Record<number, string>> = {
  [httpStatus.BAD_REQUEST]: "That plan isn't available right now. Refresh the page and try again.",
  [httpStatus.FORBIDDEN]: "Only the team owner can choose the plan.",
  [httpStatus.NOT_FOUND]: "This team no longer exists.",
  [httpStatus.CONFLICT]: "This team already has a subscription. Refresh the page to see it.",
  [httpStatus.TOO_MANY_REQUESTS]: "Too many attempts. Wait a moment and try again.",
};

export function getPlanSelectionErrorMessage(err: unknown): string {
  return getErrorMessage(err, "Failed to save the selected plan", PLAN_SELECTION_STATUS_MESSAGES);
}

export const billingAddressRequiredMessage =
  "Add a billing address in the section below, then pick a plan.";

export function isBillingAddressRequiredError(err: unknown): boolean {
  return err instanceof ApiError && err.message === errors.BILLING_ADDRESS_REQUIRED;
}

const PLAN_MUTATION_STATUS_MESSAGES: Readonly<Record<number, string>> = {
  [httpStatus.BAD_REQUEST]: "That change isn't valid. Refresh the page and try again.",
  [httpStatus.FORBIDDEN]: "Only the team owner can change the plan.",
  [httpStatus.NOT_FOUND]: "This team no longer has an active subscription. Refresh the page.",
  [httpStatus.CONFLICT]: "That change no longer applies. Refresh the page to see the current plan.",
  [httpStatus.TOO_MANY_REQUESTS]: "Too many attempts. Wait a moment and try again.",
  [httpStatus.BAD_GATEWAY]: "Billing is unavailable right now. Try again in a moment.",
};

export interface PlanMutationErrorContext {
  plan: TeamPlanKey;
  trialing: boolean;
  usage: PlanUsage;
}

const PENDING_CHANGE_SCHEDULED_MESSAGE =
  "This team already has a change scheduled. Cancel it first, then make this one.";

function isPendingChangeScheduledError(err: unknown): boolean {
  return err instanceof ApiError && err.message === errors.PENDING_CHANGE_SCHEDULED;
}

const PLAN_PAYMENT_DECLINED_MESSAGE =
  "Your card was declined, so nothing changed and nothing was charged. Update the payment " +
  "method, then try again.";

function isPaymentDeclinedError(err: unknown): boolean {
  return err instanceof ApiError && err.message === errors.PAYMENT_DECLINED;
}

export function getPlanMutationErrorMessage(
  err: unknown,
  fallback: string,
  context: PlanMutationErrorContext,
): string {
  const capMessage = getPlanCapErrorMessage(
    err,
    context.plan,
    context.usage,
    context.trialing ? "members" : "membersAndInvites",
  );

  if (capMessage !== null) {
    return capMessage;
  }

  if (isPendingChangeScheduledError(err)) {
    return PENDING_CHANGE_SCHEDULED_MESSAGE;
  }

  if (isPaymentDeclinedError(err)) {
    return PLAN_PAYMENT_DECLINED_MESSAGE;
  }

  return getErrorMessage(err, fallback, PLAN_MUTATION_STATUS_MESSAGES);
}

const ANNUAL_SWITCH_DECLINED_MESSAGE =
  "Your card was declined, so the switch to annual billing didn't happen and nothing was " +
  "charged: this team stays on monthly billing. Update the payment method, then try again.";

const INTERVAL_MUTATION_STATUS_MESSAGES: Readonly<Record<number, string>> = {
  [httpStatus.BAD_REQUEST]: "That billing cycle isn't valid. Refresh the page and try again.",
  [httpStatus.PAYMENT_REQUIRED]: ANNUAL_SWITCH_DECLINED_MESSAGE,
  [httpStatus.FORBIDDEN]: "Only the team owner can change the billing cycle.",
  [httpStatus.NOT_FOUND]: "This team no longer has an active subscription. Refresh the page.",
  [httpStatus.CONFLICT]:
    "That switch no longer applies. Refresh the page to see the current billing cycle.",
  [httpStatus.TOO_MANY_REQUESTS]: "Too many attempts. Wait a moment and try again.",
  [httpStatus.BAD_GATEWAY]: "Billing is unavailable right now. Try again in a moment.",
};

export function getIntervalMutationErrorMessage(err: unknown): string {
  if (isPendingChangeScheduledError(err)) {
    return PENDING_CHANGE_SCHEDULED_MESSAGE;
  }

  if (isPaymentDeclinedError(err)) {
    return ANNUAL_SWITCH_DECLINED_MESSAGE;
  }

  return getErrorMessage(
    err,
    "Failed to switch the billing cycle",
    INTERVAL_MUTATION_STATUS_MESSAGES,
  );
}

const PAYMENT_METHOD_STATUS_MESSAGES: Readonly<Record<number, string>> = {
  [httpStatus.FORBIDDEN]: "Only the team owner can update the payment method.",
  [httpStatus.NOT_FOUND]:
    "Only the account that bought this plan can update its card. Ask whoever set up billing for " +
    "this team.",
  [httpStatus.CONFLICT]:
    "This subscription is paused, so its payment method can't be changed. Email " +
    `${emails.support} to have it resumed.`,
  [httpStatus.TOO_MANY_REQUESTS]: "Too many attempts. Wait a moment and try again.",
  [httpStatus.BAD_GATEWAY]: "Billing is unavailable right now. Try again in a moment.",
};

export function getPaymentMethodErrorMessage(err: unknown): string {
  return getErrorMessage(err, "Failed to open the payment method", PAYMENT_METHOD_STATUS_MESSAGES);
}

function formatEffectiveOn(periodEnd: string | null): string {
  return periodEnd === null ? "" : `, on ${formatBillingDate(periodEnd)}`;
}

function describeDowngradeHold(currentPlanLabel: string, target: TeamPlanKey): string {
  return (
    `You keep ${currentPlanLabel} until then, but the team can't grow past ` +
    `${planLabels[target]}'s limits.`
  );
}

export interface PendingChangeSummary {
  cancelLabel: string;
  detail: string;
  title: string;
}

export function summarizePendingChange(plan: TeamPlanDto): PendingChangeSummary | null {
  const pending = plan.pendingChange;

  if (pending === null) {
    return null;
  }

  const on = formatBillingDate(pending.effectiveAt);

  if (pending.cancel) {
    return {
      cancelLabel: "Keep subscription",
      detail:
        plan.status === "trialing"
          ? `The trial ends on ${on} and team access becomes restricted. There is no renewal ` +
            `charge.`
          : `Team access becomes restricted on ${on}. Nothing changes before then. Keep the ` +
            `subscription to change the plan instead.`,
      title: "Cancellation scheduled",
    };
  }

  if (pending.plan !== null) {
    const currentPlanLabel = plan.plan === null ? "the current plan" : planLabels[plan.plan];

    return {
      cancelLabel: "Cancel this change",
      detail:
        `Takes effect at the next billing cycle, on ${on}. ` +
        describeDowngradeHold(currentPlanLabel, pending.plan),
      title: `Downgrade to ${planLabels[pending.plan]}`,
    };
  }

  if (pending.interval !== null) {
    const currentCycle =
      plan.billingInterval === null
        ? "the current"
        : billingIntervalAdjectives[plan.billingInterval];
    const price =
      plan.plan === null ? null : resolvePlanPrice(plan.plan, plan.prices, pending.interval);
    const renewal =
      plan.plan === null
        ? ""
        : ` From that date, ${planLabels[plan.plan]} renews at ` +
          `${formatPlanCyclePrice(plan.plan, price, pending.interval)}.`;

    return {
      cancelLabel: "Cancel this change",
      detail: `You keep ${currentCycle} billing until then.${renewal} Nothing is charged today.`,
      title: `Switches to ${billingIntervalAdjectives[pending.interval]} billing on ${on}`,
    };
  }

  return null;
}

export function periodLabel(plan: TeamPlanDto): string {
  if (plan.pendingChange?.cancel === true) {
    return "Access ends on";
  }

  return plan.status === "trialing" ? "Trial ends" : "Renews";
}

export interface PlanConfirmCopy {
  confirmLabel: string;
  description: string;
  doneLabel: string;
  failedLabel: string;
  pendingLabel: string;
  title: string;
}

export function getPlanChangeIntro(trialing: boolean): string {
  return trialing
    ? "A change applies immediately and does not move the trial end date. Nothing is charged today."
    : "An upgrade starts immediately and is prorated. A downgrade takes effect at the next " +
        "billing cycle.";
}

export interface PlanChangeTiming {
  periodEnd: string | null;
  trialing: boolean;
}

export function getPlanChangeNote(
  currentPlan: TeamPlanKey,
  target: SelfServeTeamPlanKey,
  timing: PlanChangeTiming,
): string {
  if (timing.trialing) {
    return "Applies now. No charge during the trial.";
  }

  if (planRank[target] > planRank[currentPlan]) {
    return "Applies now, prorated for the rest of this billing cycle.";
  }

  return timing.periodEnd === null
    ? "Applies at the end of this billing cycle."
    : `Applies on ${formatBillingDate(timing.periodEnd)}, at the end of this billing cycle.`;
}

export interface PlanChangeConfirmOptions {
  interval: BillingInterval;
  periodEnd: string | null;
  price: TeamPlanPriceDto | null;
  trialing: boolean;
}

function formatTrialEnd(periodEnd: string | null): string {
  return periodEnd === null ? "" : ` on ${formatBillingDate(periodEnd)}`;
}

export function getPlanChangeConfirmCopy(
  currentPlan: TeamPlanKey,
  target: SelfServeTeamPlanKey,
  options: PlanChangeConfirmOptions,
): PlanConfirmCopy {
  const targetLabel = planLabels[target];
  const targetPrice = formatPlanCyclePrice(target, options.price, options.interval);

  if (options.trialing) {
    return {
      confirmLabel: `Switch to ${targetLabel}`,
      description:
        `${targetLabel} and its limits apply immediately, at no charge. The trial still ends` +
        `${formatTrialEnd(options.periodEnd)}, then renewal is ${targetPrice}.`,
      doneLabel: "Switched",
      failedLabel: failedLabel("switch"),
      pendingLabel: "Switching…",
      title: `Switch to ${targetLabel}`,
    };
  }

  if (planRank[target] > planRank[currentPlan]) {
    return {
      confirmLabel: `Upgrade to ${targetLabel}`,
      description:
        `${targetLabel} starts immediately. The prorated difference for the rest of this billing ` +
        `cycle is charged now, then ${targetPrice}.`,
      doneLabel: "Upgraded",
      failedLabel: failedLabel("upgrade"),
      pendingLabel: "Upgrading…",
      title: `Upgrade to ${targetLabel}`,
    };
  }

  return {
    confirmLabel: "Schedule downgrade",
    description:
      `${targetLabel} takes effect at the next billing cycle${formatEffectiveOn(options.periodEnd)}. ` +
      `${describeDowngradeHold(planLabels[currentPlan], target)} Nothing is charged today.`,
    doneLabel: "Scheduled",
    failedLabel: failedLabel("schedule"),
    pendingLabel: "Scheduling…",
    title: `Downgrade to ${targetLabel}`,
  };
}

export interface IntervalChangeContext {
  interval: BillingInterval;
  periodEnd: string | null;
  plan: SelfServeTeamPlanKey;
  prices: SelfServePlanPricesDto;
  trialing: boolean;
}

export function getIntervalChangeTarget(interval: BillingInterval): BillingInterval {
  return interval === "month" ? "year" : "month";
}

export interface IntervalChangeCopy {
  actionBadge?: string;
  actionLabel: string;
  description: string;
}

export function getIntervalChangeCopy(context: IntervalChangeContext): IntervalChangeCopy {
  if (context.interval === "month") {
    return {
      actionBadge: annualSavingsLabel,
      actionLabel: "Switch to annual",
      description: context.trialing
        ? "During the trial the switch applies now, at no charge."
        : "The switch applies now and charges the year, less credit for the unused part of " +
          "this month.",
    };
  }

  return context.trialing
    ? {
        actionLabel: "Switch to monthly",
        description: "During the trial the switch applies now, at no charge.",
      }
    : {
        actionLabel: "Switch to monthly at renewal",
        description:
          `Monthly billing starts when the paid year ends${formatEffectiveOn(context.periodEnd)}. ` +
          "Nothing is charged today.",
      };
}

export function getIntervalChangeConfirmCopy(context: IntervalChangeContext): PlanConfirmCopy {
  const target = getIntervalChangeTarget(context.interval);
  const targetPrice = resolveSelfServePlanPrice(context.plan, context.prices, target);
  const targetCyclePrice = formatPlanCyclePrice(context.plan, targetPrice, target);
  const planLabel = planLabels[context.plan];

  if (context.trialing) {
    return {
      confirmLabel: `Switch to ${billingIntervalAdjectives[target]}`,
      description:
        `${billingIntervalLabels[target]} billing applies immediately, at no charge. The ` +
        `trial still ends${formatTrialEnd(context.periodEnd)}, then ${planLabel} renews at ` +
        `${targetCyclePrice}.`,
      doneLabel: "Switched",
      failedLabel: failedLabel("switch"),
      pendingLabel: "Switching…",
      title: `Switch to ${billingIntervalAdjectives[target]} billing`,
    };
  }

  if (target === "year") {
    const charge =
      targetPrice === null ? "the annual price" : formatPlanPrice(context.plan, targetPrice);

    return {
      confirmLabel: "Switch to annual",
      description:
        `${planLabel} switches to annual billing now. Charged today: ${charge}, less credit for ` +
        "the unused part of this month, plus tax. The next renewal is a year from today.",
      doneLabel: "Switched",
      failedLabel: failedLabel("switch"),
      pendingLabel: "Switching…",
      title: `Switch to annual (${annualSavingsLabel})`,
    };
  }

  return {
    confirmLabel: "Schedule switch",
    description:
      `Annual billing continues until the paid year ends${formatEffectiveOn(context.periodEnd)}. ` +
      `Then ${planLabel} renews monthly at ${targetCyclePrice}. Nothing is charged today.`,
    doneLabel: "Scheduled",
    failedLabel: failedLabel("schedule"),
    pendingLabel: "Scheduling…",
    title: "Switch to monthly at renewal",
  };
}

export function getIntervalChangeSuccessMessage(
  target: BillingInterval,
  trialing: boolean,
  periodEnd: string | null,
): string {
  if (trialing) {
    return (
      `Trial switched to ${billingIntervalAdjectives[target]} billing. ` +
      "The trial end date is unchanged."
    );
  }

  if (target === "year") {
    return "Switched to annual billing.";
  }

  return periodEnd === null
    ? "Switch to monthly billing scheduled for the end of the paid year."
    : `Switch to monthly billing scheduled for ${formatBillingDate(periodEnd)}.`;
}

export function getCancelPlanConfirmCopy(
  currentPlan: TeamPlanKey,
  periodEnd: string | null,
  trialing: boolean,
): PlanConfirmCopy {
  if (trialing) {
    return {
      confirmLabel: "Cancel trial renewal",
      description:
        `${planLabels[currentPlan]} remains available until the trial ends` +
        `${formatEffectiveOn(periodEnd)}. There is no renewal charge. Team access becomes ` +
        `restricted once the cancellation is confirmed.`,
      doneLabel: "Canceled",
      failedLabel: failedLabel("cancel"),
      pendingLabel: "Canceling…",
      title: "Cancel renewal after the trial",
    };
  }

  return {
    confirmLabel: "Cancel subscription",
    description:
      `${planLabels[currentPlan]} runs until the end of this billing cycle` +
      `${formatEffectiveOn(periodEnd)}, then team access is restricted. Team data stays ` +
      `available to the owner for cleanup. You can keep the subscription any time before that ` +
      `date.`,
    doneLabel: "Canceled",
    failedLabel: failedLabel("cancel"),
    pendingLabel: "Canceling…",
    title: "Cancel this subscription",
  };
}
