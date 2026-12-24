import type { TeamSubscriptionStatus } from "@huglead/storage-values";
import { TeamPlanStatusSchema } from "@huglead/storage-values";
import * as z from "zod";

export { TeamPlanStatusSchema } from "@huglead/storage-values";

export type TeamPlanStatusDto = z.infer<typeof TeamPlanStatusSchema>;

export const TeamAccessStateSchema = z.enum(["normal", "restricted"]);

export type TeamAccessStateDto = z.infer<typeof TeamAccessStateSchema>;

export const TeamPlanSchema = z.object({
  accessState: TeamAccessStateSchema.describe(
    "Whether the team can use Huglead fully or is restricted until it subscribes.",
  ),
  status: TeamPlanStatusSchema.nullable().describe(
    "The subscription's status, or null without a subscription.",
  ),
  currentPeriodStart: z
    .string()
    .nullable()
    .describe("When the current billing period started, or null."),
  currentPeriodEnd: z
    .string()
    .nullable()
    .describe("When the current billing period ends, or null."),
  cancelsAt: z
    .string()
    .nullable()
    .describe("When a scheduled cancellation ends the subscription, or null without one."),
  canManage: z.boolean().describe("Whether you can manage the team's billing."),
});

export type TeamPlanDto = z.infer<typeof TeamPlanSchema>;

export const TeamPlanResponseSchema = z.object({
  success: z.literal(true),
  data: TeamPlanSchema,
});

export type TeamPlanResponse = z.infer<typeof TeamPlanResponseSchema>;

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

export interface TeamPlanViewInput {
  accessState: TeamAccessStateDto;
  status: TeamSubscriptionStatus | null;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
  cancelsAt: Date | null;
}

export function toTeamPlanDto(input: TeamPlanViewInput, canManage: boolean): TeamPlanDto {
  return {
    accessState: input.accessState,
    status: input.status,
    currentPeriodStart: input.currentPeriodStart?.toISOString() ?? null,
    currentPeriodEnd: input.currentPeriodEnd?.toISOString() ?? null,
    cancelsAt: input.cancelsAt?.toISOString() ?? null,
    canManage,
  };
}
