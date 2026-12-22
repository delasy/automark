import type { BillingInterval, TeamPlan, TeamSubscriptionStatus } from "@automark/storage-values";
import {
  BillingIntervalSchema,
  TeamPlanKeySchema,
  TeamPlanStatusSchema,
} from "@automark/storage-values";
import * as z from "zod";
import { errors } from "../constants/error.constant.js";
import {
  isSelfServePlan,
  planKeys,
  selfServePlanKeys,
  type TeamPlanLimits,
} from "../constants/plan.constant.js";
import { keyedObjectSchema } from "../utils/record.util.js";

export {
  BillingIntervalSchema,
  TeamPlanKeySchema,
  TeamPlanStatusSchema,
} from "@automark/storage-values";

export type TeamPlanKeyDto = z.infer<typeof TeamPlanKeySchema>;

export type TeamPlanStatusDto = z.infer<typeof TeamPlanStatusSchema>;

export const TeamAccessStateSchema = z.enum(["normal", "restricted"]);

export type TeamAccessStateDto = z.infer<typeof TeamAccessStateSchema>;

export const TeamPlanPriceSchema = z.object({
  amount: z.number(),
  currency: z.string(),
});

export type TeamPlanPriceDto = z.infer<typeof TeamPlanPriceSchema>;

export const PlanIntervalPricesSchema = z.object({
  monthly: TeamPlanPriceSchema.nullable(),
  annual: TeamPlanPriceSchema.nullable(),
});

export type PlanIntervalPricesDto = z.infer<typeof PlanIntervalPricesSchema>;

export const SelfServePlanPricesSchema = keyedObjectSchema(
  selfServePlanKeys,
  PlanIntervalPricesSchema,
);

export type SelfServePlanPricesDto = z.infer<typeof SelfServePlanPricesSchema>;

const NO_INTERVAL_PRICES: PlanIntervalPricesDto = { monthly: null, annual: null };

export const TeamPlanPendingChangeSchema = z.object({
  plan: TeamPlanKeySchema.nullable(),
  interval: BillingIntervalSchema.nullable(),
  cancel: z.boolean(),
  effectiveAt: z.string(),
});

export type TeamPlanPendingChangeDto = z.infer<typeof TeamPlanPendingChangeSchema>;

export const TeamPlanLimitsSchema = z.object({
  members: z
    .number()
    .nullable()
    .describe("The most members the team can have, pending invites included; null for no cap."),
}) satisfies z.ZodType<TeamPlanLimits>;

export const TeamPlanSchema = z.object({
  plan: TeamPlanKeySchema.nullable().describe("The team's plan, or null without one."),
  onboardingPlan: TeamPlanKeySchema.nullable().describe(
    "The plan picked while setting the team up, before it subscribed; null once it has a subscription.",
  ),
  onboardingBillingInterval: BillingIntervalSchema.nullable().describe(
    "The billing interval picked with onboardingPlan, or null.",
  ),
  accessState: TeamAccessStateSchema.describe(
    "Whether the team can use Automark fully or is restricted until it subscribes.",
  ),
  status: TeamPlanStatusSchema.nullable().describe(
    "The subscription's status, or null without a subscription.",
  ),
  billingInterval: BillingIntervalSchema.nullable().describe(
    "How often the subscription bills, or null without one.",
  ),
  trialEligible: z.boolean().describe("Whether the team can still start a free trial."),
  memberCount: z.number().describe("How many members the team has."),
  limits: TeamPlanLimitsSchema.nullable().describe(
    "The plan's caps, or null when the team has no plan or its access is restricted.",
  ),
  prices: SelfServePlanPricesSchema,
  currentPeriodStart: z
    .string()
    .nullable()
    .describe("When the current billing period started, or null."),
  currentPeriodEnd: z
    .string()
    .nullable()
    .describe("When the current billing period ends, or null."),
  pendingChange: TeamPlanPendingChangeSchema.nullable().describe(
    "A plan change scheduled for the period's end, or null.",
  ),
  canManage: z.boolean().describe("Whether you can change the team's plan."),
});

export type TeamPlanDto = z.infer<typeof TeamPlanSchema>;

export const TeamPlanResponseSchema = z.object({
  success: z.literal(true),
  data: TeamPlanSchema,
});

export type TeamPlanResponse = z.infer<typeof TeamPlanResponseSchema>;

export const ScheduledPlanDowngradeSchema = z.object({
  plan: TeamPlanKeySchema,
  effectiveAt: z.string(),
});

export type ScheduledPlanDowngradeDto = z.infer<typeof ScheduledPlanDowngradeSchema>;

export interface ScheduledPlanDowngradeInput {
  plan: TeamPlan;
  effectiveAt: Date;
}

export const PlanLimitReachedResponseSchema = z.object({
  success: z.literal(false),
  message: z.literal(errors.PLAN_LIMIT_REACHED),
  plan: TeamPlanKeySchema,
  scheduledDowngrade: ScheduledPlanDowngradeSchema.optional(),
});

export type PlanLimitReachedResponse = z.infer<typeof PlanLimitReachedResponseSchema>;

function toScheduledPlanDowngradeDto(
  downgrade: ScheduledPlanDowngradeInput,
): ScheduledPlanDowngradeDto {
  return { plan: downgrade.plan, effectiveAt: downgrade.effectiveAt.toISOString() };
}

export function toPlanLimitReachedResponseDto(
  plan: TeamPlan,
  scheduledDowngrade: ScheduledPlanDowngradeInput | null,
): PlanLimitReachedResponse {
  const response: PlanLimitReachedResponse = {
    success: false,
    message: errors.PLAN_LIMIT_REACHED,
    plan,
  };

  if (scheduledDowngrade !== null) {
    response.scheduledDowngrade = toScheduledPlanDowngradeDto(scheduledDowngrade);
  }

  return response;
}

export const TeamPlanCheckoutResultSchema = z.object({
  transactionId: z.string(),
});

export type TeamPlanCheckoutResultDto = z.infer<typeof TeamPlanCheckoutResultSchema>;

export const TeamPlanCheckoutResponseSchema = z.object({
  success: z.literal(true),
  data: TeamPlanCheckoutResultSchema,
});

export type TeamPlanCheckoutResponse = z.infer<typeof TeamPlanCheckoutResponseSchema>;

export const TeamPaymentMethodLinkSchema = z.object({ url: z.url() });

export type TeamPaymentMethodLinkDto = z.infer<typeof TeamPaymentMethodLinkSchema>;

export const TeamPaymentMethodLinkResponseSchema = z.object({
  success: z.literal(true),
  data: TeamPaymentMethodLinkSchema,
});

export type TeamPaymentMethodLinkResponse = z.infer<typeof TeamPaymentMethodLinkResponseSchema>;

export const PlanCatalogEntrySchema = z.object({
  plan: TeamPlanKeySchema,
  prices: PlanIntervalPricesSchema,
});

export type PlanCatalogEntryDto = z.infer<typeof PlanCatalogEntrySchema>;

export const PlanCatalogSchema = z.object({ plans: z.array(PlanCatalogEntrySchema) });

export type PlanCatalogDto = z.infer<typeof PlanCatalogSchema>;

export const PlanCatalogResponseSchema = z.object({
  success: z.literal(true),
  data: PlanCatalogSchema,
});

export type PlanCatalogResponse = z.infer<typeof PlanCatalogResponseSchema>;

export function toPlanCatalogDto(prices: SelfServePlanPricesDto): PlanCatalogDto {
  return {
    plans: planKeys.map((plan) => ({
      plan,
      prices: isSelfServePlan(plan) ? prices[plan] : NO_INTERVAL_PRICES,
    })),
  };
}

export interface TeamPlanPendingChangeInput {
  plan: TeamPlan | null;
  interval: BillingInterval | null;
  cancel: boolean;
  effectiveAt: Date;
}

export interface TeamPlanViewInput {
  plan: TeamPlan | null;
  onboardingPlan: TeamPlan | null;
  onboardingBillingInterval: BillingInterval | null;
  accessState: TeamAccessStateDto;
  status: TeamSubscriptionStatus | null;
  billingInterval: BillingInterval | null;
  trialEligible: boolean;
  memberCount: number;
  limits: TeamPlanLimits | null;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
  pendingChange: TeamPlanPendingChangeInput | null;
}

export function toTeamPlanDto(
  input: TeamPlanViewInput,
  canManage: boolean,
  prices: SelfServePlanPricesDto,
): TeamPlanDto {
  return {
    plan: input.plan,
    onboardingPlan: input.onboardingPlan,
    onboardingBillingInterval: input.onboardingBillingInterval,
    accessState: input.accessState,
    status: input.status,
    billingInterval: input.billingInterval,
    trialEligible: input.trialEligible,
    memberCount: input.memberCount,
    limits: input.limits,
    prices,
    currentPeriodStart:
      input.currentPeriodStart === null ? null : input.currentPeriodStart.toISOString(),
    currentPeriodEnd: input.currentPeriodEnd === null ? null : input.currentPeriodEnd.toISOString(),
    pendingChange:
      input.pendingChange === null
        ? null
        : {
            plan: input.pendingChange.plan,
            interval: input.pendingChange.interval,
            cancel: input.pendingChange.cancel,
            effectiveAt: input.pendingChange.effectiveAt.toISOString(),
          },
    canManage,
  };
}
