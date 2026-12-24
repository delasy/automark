import * as z from "zod";

export const TeamPlanCustomDataSchema = z.object({
  kind: z.literal("team_plan"),
  teamId: z.uuid(),
});

export type TeamPlanCustomData = z.infer<typeof TeamPlanCustomDataSchema>;
