import { hugleadPlan } from "@huglead/shared/constants";
import { formatCurrency } from "@huglead/shared/utils";

export const PLAN_PRICE = formatCurrency(hugleadPlan.PRICE.amount, {
  currency: hugleadPlan.PRICE.currency,
});

export const PLAN_MONTHLY_PRICE = `${PLAN_PRICE} a ${hugleadPlan.INTERVAL}`;

export const PLAN_PER_INTERVAL = `per ${hugleadPlan.INTERVAL}`;

export const FIRST_PAYMENT_REFUND_DAYS = 14;
