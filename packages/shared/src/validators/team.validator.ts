import * as z from "zod";
import { isReservedTeamSlug, team } from "../constants/team.constant.js";
import { AssignableTeamRoleSchema } from "../dtos/team.dto.js";
import { refineSafeName } from "./safe-name.validator.js";

export const inviteEmailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));

export const teamNameSchema = refineSafeName(
  z
    .string()
    .trim()
    .min(team.name.MIN_LENGTH, `At least ${team.name.MIN_LENGTH} characters`)
    .max(team.name.MAX_LENGTH, "Name is too long"),
);

export const teamSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(team.slug.MIN_LENGTH, `At least ${team.slug.MIN_LENGTH} characters`)
  .max(team.slug.MAX_LENGTH, "Slug is too long")
  .regex(team.slug.PATTERN, "Use lowercase letters, numbers, and single hyphens");

export function isPossibleTeamSlug(value: string): boolean {
  return teamSlugSchema.safeParse(value).success && !isReservedTeamSlug(value);
}

const TEAM_NAME_DESCRIPTION = "The team's display name, without < or > or a link.";

const TEAM_SLUG_DESCRIPTION =
  "The team's handle in its Automark page URLs. A slug another team uses, or a reserved one, " +
  "fails the call.";

export const CreateTeamBodySchema = z.object({
  name: teamNameSchema.describe(TEAM_NAME_DESCRIPTION),
  slug: teamSlugSchema.describe(TEAM_SLUG_DESCRIPTION),
});

export type CreateTeamBody = z.infer<typeof CreateTeamBodySchema>;

export const UpdateTeamBodySchema = z
  .object({
    name: teamNameSchema
      .optional()
      .describe(`${TEAM_NAME_DESCRIPTION} Omit it to keep the current name.`),
    slug: teamSlugSchema
      .optional()
      .describe(
        `${TEAM_SLUG_DESCRIPTION} The team's page URLs change with it. Omit it to keep the ` +
          "current slug.",
      ),
  })
  .refine((data) => data.name !== undefined || data.slug !== undefined, {
    error: "Provide a name or slug to update",
  });

export type UpdateTeamBody = z.infer<typeof UpdateTeamBodySchema>;

export const SlugAvailableQuerySchema = z.object({
  slug: z.string().trim().toLowerCase().min(1).max(team.slug.MAX_LENGTH),
  excludeTeamId: z.uuid().optional(),
});

export type SlugAvailableQuery = z.infer<typeof SlugAvailableQuerySchema>;

export const TeamMembershipQuerySchema = z.object({
  slug: z.string().trim().toLowerCase().min(1).max(team.slug.MAX_LENGTH),
});

export type TeamMembershipQuery = z.infer<typeof TeamMembershipQuerySchema>;

export const InviteMemberBodySchema = z.object({
  email: inviteEmailSchema,
  role: AssignableTeamRoleSchema,
});

export type InviteMemberBody = z.infer<typeof InviteMemberBodySchema>;

export const ChangeMemberRoleBodySchema = z.object({
  role: AssignableTeamRoleSchema,
});

export type ChangeMemberRoleBody = z.infer<typeof ChangeMemberRoleBodySchema>;

export function slugifyTeamName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, team.slug.MAX_LENGTH)
    .replace(/-+$/g, "");
}
