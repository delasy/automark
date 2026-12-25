import { OrganizationPlanStatusSchema } from "@huglead/storage-values";
import * as z from "zod";

export const SeedOrganizationSubscriptionE2eBodySchema = z.object({
  status: OrganizationPlanStatusSchema,
  pendingCancel: z.boolean().optional(),
});

export type SeedOrganizationSubscriptionE2eBody = z.infer<
  typeof SeedOrganizationSubscriptionE2eBodySchema
>;
