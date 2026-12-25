import type { Team } from "@huglead/db";
import { TeamRoleSchema } from "@huglead/storage-values";
import * as z from "zod";
import { TeamAccessStateSchema, type TeamAccessStateDto } from "./team-plan.dto.js";

export { TeamRoleSchema } from "@huglead/storage-values";

export type TeamRole = z.infer<typeof TeamRoleSchema>;

export const AssignableTeamRoleSchema = z.enum(["admin", "member"]);

export type AssignableTeamRole = z.infer<typeof AssignableTeamRoleSchema>;

export const TeamSchema = z.object({
  accessState: TeamAccessStateSchema.describe(
    "Whether the team can use Huglead fully or is restricted.",
  ),
  createdAt: z.string().describe("When the team was created."),
  id: z.uuid().describe("The team's id."),
  logoUrl: z.url().nullable().describe("The address of the team's logo, or null when it has none."),
  name: z.string().describe("The team's name."),
  onboardingRequired: z
    .boolean()
    .describe("Whether the team still has to finish signing up in the app."),
  slug: z.string().describe("The team's slug, used in its app addresses."),
  viewerRole: TeamRoleSchema.describe("Your role in the team."),
});

export type TeamDto = z.infer<typeof TeamSchema>;

export const TeamResponseSchema = z.object({
  success: z.literal(true),
  data: TeamSchema,
});

export type TeamResponse = z.infer<typeof TeamResponseSchema>;

export const TeamLogoResponseSchema = z.object({
  success: z.literal(true),
  data: TeamSchema.pick({ logoUrl: true }),
});

export type TeamLogoResponse = z.infer<typeof TeamLogoResponseSchema>;

export const TeamListResponseSchema = z.object({
  success: z.literal(true),
  data: z.array(TeamSchema),
  lastTeamId: z
    .uuid()
    .nullable()
    .describe(
      "The id of the listed team the user last opened in the web app, or null when they opened none of them.",
    ),
});

export type TeamListResponse = z.infer<typeof TeamListResponseSchema>;

export const LastTeamResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    team: TeamSchema.nullable(),
  }),
});

export type LastTeamResponse = z.infer<typeof LastTeamResponseSchema>;

export const SlugUnavailableReasonSchema = z.enum(["taken", "reserved", "invalid"]);

export type SlugUnavailableReason = z.infer<typeof SlugUnavailableReasonSchema>;

export const SlugAvailableResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    available: z.boolean(),
    reason: SlugUnavailableReasonSchema.optional(),
  }),
});

export type SlugAvailableResponse = z.infer<typeof SlugAvailableResponseSchema>;

export const TeamMembershipResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    member: z
      .boolean()
      .describe("Whether the current user belongs to the active team with the slug."),
  }),
});

export type TeamMembershipResponse = z.infer<typeof TeamMembershipResponseSchema>;

export function toTeamDto(
  team: Team,
  viewerRole: TeamRole,
  accessState: TeamAccessStateDto,
  onboardingRequired: boolean,
  logoUrl: string | null,
): TeamDto {
  return {
    accessState,
    createdAt: team.createdAt.toISOString(),
    id: team.id,
    logoUrl,
    name: team.name,
    onboardingRequired,
    slug: team.slug,
    viewerRole,
  };
}
