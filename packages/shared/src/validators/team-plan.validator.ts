import {
  BillingIntervalSchema,
  TeamPlanKeySchema,
  TeamPlanStatusSchema,
} from "@automark/storage-values";
import * as z from "zod";
import { selfServePlanKeys } from "../constants/plan.constant.js";

export const TeamPlanCheckoutBodySchema = z.object({
  plan: z.enum(selfServePlanKeys),
  interval: BillingIntervalSchema,
});

export type TeamPlanCheckoutBody = z.infer<typeof TeamPlanCheckoutBodySchema>;

export const SelectOnboardingPlanBodySchema = z.object({
  plan: z.enum(selfServePlanKeys),
  interval: BillingIntervalSchema,
});

export type SelectOnboardingPlanBody = z.infer<typeof SelectOnboardingPlanBodySchema>;

export const ChangeTeamPlanBodySchema = z.object({
  plan: z.enum(selfServePlanKeys),
});

export type ChangeTeamPlanBody = z.infer<typeof ChangeTeamPlanBodySchema>;

export const ChangeTeamBillingIntervalBodySchema = z.object({
  interval: BillingIntervalSchema,
});

export type ChangeTeamBillingIntervalBody = z.infer<typeof ChangeTeamBillingIntervalBodySchema>;

export const SeedTeamSubscriptionE2eBodySchema = z.object({
  status: TeamPlanStatusSchema,
  plan: TeamPlanKeySchema,
  interval: BillingIntervalSchema.optional(),
  pendingCancel: z.boolean().optional(),
});

export type SeedTeamSubscriptionE2eBody = z.infer<typeof SeedTeamSubscriptionE2eBodySchema>;
