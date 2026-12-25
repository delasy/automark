import * as z from "zod";

const CurrentCustomDataSchema = z.object({
  kind: z.literal("organization_plan"),
  organizationId: z.uuid(),
});

export type OrganizationPlanCustomData = z.infer<typeof CurrentCustomDataSchema>;

const FormerCustomDataSchema = z
  .object({ kind: z.literal("team_plan"), teamId: z.uuid() })
  .transform(({ teamId }): OrganizationPlanCustomData => ({
    kind: "organization_plan",
    organizationId: teamId,
  }));

export const OrganizationPlanCustomDataSchema = z.union([
  CurrentCustomDataSchema,
  FormerCustomDataSchema,
]);
