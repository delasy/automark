import * as z from "zod";

export const planKeys = ["solo", "organization", "business", "enterprise"] as const;
export const OrganizationPlanKeySchema = z.enum(planKeys);
export type OrganizationPlan = z.infer<typeof OrganizationPlanKeySchema>;
export const OrganizationPlan = OrganizationPlanKeySchema.enum;

export const billingIntervals = ["month", "year"] as const;
export const BillingIntervalSchema = z.enum(billingIntervals);
export type BillingInterval = z.infer<typeof BillingIntervalSchema>;
export const BillingInterval = BillingIntervalSchema.enum;

export const OrganizationPlanStatusSchema = z.enum([
  "trialing",
  "active",
  "past_due",
  "paused",
  "canceled",
]);
export type OrganizationSubscriptionStatus = z.infer<typeof OrganizationPlanStatusSchema>;
export const OrganizationSubscriptionStatus = OrganizationPlanStatusSchema.enum;

export const accessibleSubscriptionStatuses = [
  "trialing",
  "active",
  "past_due",
] as const satisfies readonly OrganizationSubscriptionStatus[];

export const OrganizationRoleSchema = z.enum(["owner", "admin", "member"]);
export type OrganizationRole = z.infer<typeof OrganizationRoleSchema>;
export const OrganizationRole = OrganizationRoleSchema.enum;

export * from "./engine.js";
