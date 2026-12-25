import type { billingIntervals, planKeys } from "@huglead/storage-values";

export { accessibleSubscriptionStatuses } from "@huglead/storage-values";

type StoredPlanKey = (typeof planKeys)[number];

export type BillingInterval = (typeof billingIntervals)[number];

interface PlanPrice {
  amount: number;
  currency: string;
}

interface HugleadPlan {
  INTERVAL: BillingInterval;
  KEY: string;
  PRICE: Readonly<PlanPrice>;
  STORED_KEY: StoredPlanKey;
}

export const hugleadPlan = {
  INTERVAL: "month",
  KEY: "organization",
  PRICE: { amount: 100, currency: "USD" },
  STORED_KEY: "team",
} as const satisfies HugleadPlan;

export type HugleadPlanKey = (typeof hugleadPlan)["KEY"];
