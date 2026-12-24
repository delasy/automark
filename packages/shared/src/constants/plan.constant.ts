import type { billingIntervals, planKeys } from "@huglead/storage-values";

export { accessibleSubscriptionStatuses } from "@huglead/storage-values";

export type TeamPlanKey = (typeof planKeys)[number];

export type BillingInterval = (typeof billingIntervals)[number];

interface PlanPrice {
  amount: number;
  currency: string;
}

interface HugleadPlan {
  INTERVAL: BillingInterval;
  KEY: TeamPlanKey;
  PRICE: Readonly<PlanPrice>;
}

// The one plan Huglead sells. The api opens checkout only on a Paddle price that equals it
// (apps/api/src/lib/payments/paddle-price-catalog.ts).
export const hugleadPlan = {
  INTERVAL: "month",
  KEY: "team",
  PRICE: { amount: 100, currency: "USD" },
} as const satisfies HugleadPlan;
