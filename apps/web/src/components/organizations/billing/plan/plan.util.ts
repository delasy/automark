import { emails, errors, httpStatus } from "@huglead/shared/constants";
import type { OrganizationPlanDto } from "@huglead/shared/dtos";
import { ApiError, getErrorMessage, type StatusMessages } from "../../../../lib/api-response";

export type SubscriptionState =
  | { kind: "active"; renewsAt: string | null }
  | { kind: "canceling"; endsAt: string }
  | { kind: "confirming" }
  | { kind: "ended" }
  | { kind: "none" }
  | { endsAt: string | null; kind: "overdue" }
  | { kind: "paused" };

export function getSubscriptionState(
  plan: OrganizationPlanDto,
  activationPending: boolean,
): SubscriptionState {
  switch (plan.status) {
    case "active":
    case "trialing":
      return plan.cancelsAt === null
        ? { kind: "active", renewsAt: plan.currentPeriodEnd }
        : { endsAt: plan.cancelsAt, kind: "canceling" };
    case "past_due":
      return { endsAt: plan.cancelsAt, kind: "overdue" };
    case "paused":
      return { kind: "paused" };
    case "canceled":
      return { kind: activationPending ? "confirming" : "ended" };
    case null:
      return { kind: activationPending ? "confirming" : "none" };
  }
}

const TOO_MANY_ATTEMPTS = "Too many attempts. Wait a moment and try again.";

const SUBSCRIPTION_CHANGED = "Your subscription has changed. Check it above and try again.";

const CHECKOUT_STATUS_MESSAGES: StatusMessages = {
  [httpStatus.FORBIDDEN]: "Only the owner can subscribe.",
  [httpStatus.NOT_FOUND]: "This account no longer exists.",
  [httpStatus.CONFLICT]: "You already have a subscription.",
  [httpStatus.TOO_MANY_REQUESTS]: TOO_MANY_ATTEMPTS,
  [httpStatus.BAD_GATEWAY]: "Checkout is unavailable right now. Try again in a moment.",
};

export function isPaymentConfirming(err: unknown): boolean {
  return err instanceof ApiError && err.message === errors.SUBSCRIPTION_CONFIRMING;
}

function isPaymentInProgress(err: unknown): boolean {
  return err instanceof ApiError && err.message === errors.PAYMENT_IN_PROGRESS;
}

export function getCheckoutErrorMessage(err: unknown): string {
  if (isPaymentInProgress(err)) {
    return "Your last payment is still being processed. Try again in a few minutes.";
  }

  if (err instanceof ApiError && err.message === errors.BILLING_ADDRESS_REQUIRED) {
    return "Add your billing address before you subscribe.";
  }

  return getErrorMessage(err, "We couldn't start the checkout.", CHECKOUT_STATUS_MESSAGES);
}

export function getOnboardingCheckoutErrorMessage(err: unknown): string {
  const message = getCheckoutErrorMessage(err);

  return isPaymentInProgress(err) ? message : `${message} Nothing has been charged.`;
}

const SUBSCRIPTION_STATUS_MESSAGES: StatusMessages = {
  [httpStatus.FORBIDDEN]: "Only the owner can change the subscription.",
  [httpStatus.NOT_FOUND]: SUBSCRIPTION_CHANGED,
  [httpStatus.CONFLICT]: SUBSCRIPTION_CHANGED,
  [httpStatus.TOO_MANY_REQUESTS]: TOO_MANY_ATTEMPTS,
  [httpStatus.BAD_GATEWAY]: "Billing is unavailable right now. Try again in a moment.",
};

export function getSubscriptionErrorMessage(err: unknown, fallback: string): string {
  return getErrorMessage(err, fallback, SUBSCRIPTION_STATUS_MESSAGES);
}

const PAYMENT_METHOD_STATUS_MESSAGES: StatusMessages = {
  [httpStatus.FORBIDDEN]: "Only the owner can update the payment method.",
  [httpStatus.NOT_FOUND]: "Only the person who subscribed can update the card. Ask them to do it.",
  [httpStatus.CONFLICT]: `Your subscription is paused. Email ${emails.support} to resume it.`,
  [httpStatus.TOO_MANY_REQUESTS]: TOO_MANY_ATTEMPTS,
  [httpStatus.BAD_GATEWAY]: "The payment page is unavailable right now. Try again in a moment.",
};

export function getPaymentMethodErrorMessage(err: unknown): string {
  return getErrorMessage(err, "Failed to open the payment page", PAYMENT_METHOD_STATUS_MESSAGES);
}
