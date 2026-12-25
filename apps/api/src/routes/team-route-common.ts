import type { Team, TeamRole, TeamWithViewerAccess, TeamWithViewerRole } from "@huglead/db";
import { errors, httpStatus } from "@huglead/shared/constants";
import { ErrorResponseSchema, toTeamDto, type TeamDto } from "@huglead/shared/dtos";
import { HTTPException } from "hono/http-exception";
import * as z from "zod";
import { publicImageUrl } from "../services/public-images.service.js";
import { teamNeedsOnboarding, teamPlanService } from "../services/team-plan.service.js";

export const TeamIdParamsSchema = z.object({
  teamId: z.uuid(),
});

export const TeamInviteParamsSchema = z.object({
  teamId: z.uuid(),
  inviteId: z.uuid(),
});

export const TeamMemberParamsSchema = z.object({
  teamId: z.uuid(),
  userId: z.string().min(1),
});

export const InviteTokenParamsSchema = z.object({
  token: z.string().min(1).max(256),
});

export const teamNotFoundResponse = {
  content: { "application/json": { schema: ErrorResponseSchema } },
  description: "Team not found or caller is not a member",
} as const;

export const teamRestrictedResponse = {
  content: { "application/json": { schema: ErrorResponseSchema } },
  description: "The team has no active subscription, and the caller is not its owner",
} as const;

export const teamAdminOnlyResponse = {
  content: { "application/json": { schema: ErrorResponseSchema } },
  description: "Caller is not a team owner or admin",
} as const;

export function resolveViewerRole(team: TeamWithViewerRole): TeamRole {
  const viewerRole = team.members[0]?.role;

  if (viewerRole === undefined) {
    throw new HTTPException(httpStatus.INTERNAL_SERVER_ERROR, {
      message: errors.INTERNAL_SERVER_ERROR,
    });
  }

  return viewerRole;
}

export function resolveOnboardingRequired(
  team: TeamWithViewerAccess,
  viewerRole: TeamRole,
): boolean {
  return viewerRole === "owner" && teamNeedsOnboarding(team);
}

export function teamLogoUrl({ logoKey }: Pick<Team, "logoKey">): string | null {
  return logoKey === null ? null : publicImageUrl(logoKey);
}

export function toViewerTeamDto(team: TeamWithViewerAccess): TeamDto {
  const viewerRole = resolveViewerRole(team);

  return toTeamDto(
    team,
    viewerRole,
    teamPlanService.resolveAccessState(team),
    resolveOnboardingRequired(team, viewerRole),
    teamLogoUrl(team),
  );
}
