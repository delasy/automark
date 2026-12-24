import { emails } from "@huglead/shared/constants";
import { FIRST_PAYMENT_REFUND_DAYS } from "../plan-price";

export const REFUNDS_CONTENT = `Ask within ${FIRST_PAYMENT_REFUND_DAYS} days of paying, for any reason, and we refund it in full.

## Later payments

Later monthly payments are not refunded, except where the law gives you a right to it. Cancelling stops the next charge, and you keep access to the end of the month you have paid for.

## How to ask

Email ${emails.support} from your account's address. Paddle returns the money to your original payment method.
`;

export const REFUNDS_EYEBROW = "Refund policy";
export const REFUNDS_TITLE = `Your first payment is refundable for ${FIRST_PAYMENT_REFUND_DAYS} days`;
export const REFUNDS_PAGE_TITLE = "Refund Policy · Huglead";
export const REFUNDS_PAGE_DESCRIPTION = `Huglead refunds your first payment in full when you ask within ${FIRST_PAYMENT_REFUND_DAYS} days. What happens to later payments, and how to ask.`;
export const REFUNDS_LAST_UPDATED = "December 24, 2026";
