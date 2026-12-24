import { TeamPlanStatusSchema } from "@huglead/storage-values";
import * as z from "zod";

export const SeedTeamSubscriptionE2eBodySchema = z.object({
  status: TeamPlanStatusSchema,
  pendingCancel: z.boolean().optional(),
});

export type SeedTeamSubscriptionE2eBody = z.infer<typeof SeedTeamSubscriptionE2eBodySchema>;
