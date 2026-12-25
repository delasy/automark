import type { OrganizationSubscriptionStatus } from "@huglead/storage-values";
import { OrganizationPlanStatusSchema } from "@huglead/storage-values";
import * as z from "zod";

export { OrganizationPlanStatusSchema } from "@huglead/storage-values";

export const OrganizationAccessStateSchema = z.enum(["normal", "restricted"]);

export type OrganizationAccessStateDto = z.infer<typeof OrganizationAccessStateSchema>;

export const OrganizationPlanSchema = z.object({
  accessState: OrganizationAccessStateSchema.describe(
    "Whether the organization can use Huglead fully or is restricted until it subscribes.",
  ),
  status: OrganizationPlanStatusSchema.nullable().describe(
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
  canManage: z.boolean().describe("Whether you can manage the organization's billing."),
});

export type OrganizationPlanDto = z.infer<typeof OrganizationPlanSchema>;

export const OrganizationPlanResponseSchema = z.object({
  success: z.literal(true),
  data: OrganizationPlanSchema,
});

export type OrganizationPlanResponse = z.infer<typeof OrganizationPlanResponseSchema>;

export const OrganizationPlanCheckoutResultSchema = z.object({
  transactionId: z.string(),
});

export type OrganizationPlanCheckoutResultDto = z.infer<
  typeof OrganizationPlanCheckoutResultSchema
>;

export const OrganizationPlanCheckoutResponseSchema = z.object({
  success: z.literal(true),
  data: OrganizationPlanCheckoutResultSchema,
});

export type OrganizationPlanCheckoutResponse = z.infer<
  typeof OrganizationPlanCheckoutResponseSchema
>;

export const OrganizationPaymentMethodLinkSchema = z.object({ url: z.url() });

export type OrganizationPaymentMethodLinkDto = z.infer<typeof OrganizationPaymentMethodLinkSchema>;

export const OrganizationPaymentMethodLinkResponseSchema = z.object({
  success: z.literal(true),
  data: OrganizationPaymentMethodLinkSchema,
});

export type OrganizationPaymentMethodLinkResponse = z.infer<
  typeof OrganizationPaymentMethodLinkResponseSchema
>;

export interface OrganizationPlanViewInput {
  accessState: OrganizationAccessStateDto;
  status: OrganizationSubscriptionStatus | null;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
  cancelsAt: Date | null;
}

export function toOrganizationPlanDto(
  input: OrganizationPlanViewInput,
  canManage: boolean,
): OrganizationPlanDto {
  return {
    accessState: input.accessState,
    status: input.status,
    currentPeriodStart: input.currentPeriodStart?.toISOString() ?? null,
    currentPeriodEnd: input.currentPeriodEnd?.toISOString() ?? null,
    cancelsAt: input.cancelsAt?.toISOString() ?? null,
    canManage,
  };
}
