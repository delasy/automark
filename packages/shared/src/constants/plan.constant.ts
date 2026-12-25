import type { billingIntervals, planKeys } from "@huglead/storage-values";

export { accessibleSubscriptionStatuses } from "@huglead/storage-values";

export type BillingInterval = (typeof billingIntervals)[number];

interface PlanPrice {
  amount: number;
  currency: string;
}

interface HugleadPlan {
  INTERVAL: BillingInterval;
  KEY: (typeof planKeys)[number];
  PRICE: Readonly<PlanPrice>;
}

export const hugleadPlan = {
  INTERVAL: "month",
  KEY: "organization",
  PRICE: { amount: 100, currency: "USD" },
} as const satisfies HugleadPlan;

export type HugleadPlanKey = (typeof hugleadPlan)["KEY"];
