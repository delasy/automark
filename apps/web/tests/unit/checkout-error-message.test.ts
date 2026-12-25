import { errors, httpStatus } from "@huglead/shared/constants";
import { describe, expect, it } from "vitest";
import {
  getCheckoutErrorMessage,
  getOnboardingCheckoutErrorMessage,
  isPaymentConfirming,
} from "../../src/components/organizations/billing/plan/plan.util";
import { ApiError } from "../../src/lib/api-response";

const paying = new ApiError(errors.PAYMENT_IN_PROGRESS, httpStatus.CONFLICT);
const paid = new ApiError(errors.SUBSCRIPTION_CONFIRMING, httpStatus.CONFLICT);
const unavailable = new ApiError(errors.PAYMENT_PROVIDER_UNAVAILABLE, httpStatus.BAD_GATEWAY);

const STILL_PROCESSING = "Your last payment is still being processed. Try again in a few minutes.";

describe("a refused checkout", () => {
  it("waits for the confirmation only when the payment was made, not while it is in progress", () => {
    expect(isPaymentConfirming(paid)).toBe(true);
    expect(isPaymentConfirming(paying)).toBe(false);
  });

  it("says a payment is still being processed, and never that nothing was charged", () => {
    expect(getCheckoutErrorMessage(paying)).toBe(STILL_PROCESSING);
    expect(getOnboardingCheckoutErrorMessage(paying)).toBe(STILL_PROCESSING);
  });

  it("tells a new customer that nothing was charged when checkout is unavailable", () => {
    expect(getOnboardingCheckoutErrorMessage(unavailable)).toBe(
      "Checkout is unavailable right now. Try again in a moment. Nothing has been charged.",
    );
  });
});
