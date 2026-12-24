import * as z from "zod";

export const planKeys = ["solo", "team", "business", "enterprise"] as const;
export const TeamPlanKeySchema = z.enum(planKeys);
export type TeamPlan = z.infer<typeof TeamPlanKeySchema>;
export const TeamPlan = TeamPlanKeySchema.enum;

export const billingIntervals = ["month", "year"] as const;
export const BillingIntervalSchema = z.enum(billingIntervals);
export type BillingInterval = z.infer<typeof BillingIntervalSchema>;
export const BillingInterval = BillingIntervalSchema.enum;

export const TeamPlanStatusSchema = z.enum([
  "trialing",
  "active",
  "past_due",
  "paused",
  "canceled",
]);
export type TeamSubscriptionStatus = z.infer<typeof TeamPlanStatusSchema>;
export const TeamSubscriptionStatus = TeamPlanStatusSchema.enum;

export const accessibleSubscriptionStatuses = [
  "trialing",
  "active",
  "past_due",
] as const satisfies readonly TeamSubscriptionStatus[];

export const TeamRoleSchema = z.enum(["owner", "admin", "member"]);
export type TeamRole = z.infer<typeof TeamRoleSchema>;
export const TeamRole = TeamRoleSchema.enum;

export * from "./engine.js";
