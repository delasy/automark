import type { TeamAccessProjection } from "@automark/db";
import { errors, httpStatus } from "@automark/shared/constants";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { teamPlanService, teamService } from "../services/index.js";
import { isTeamAdmin, isTeamOwner, type TeamWithMembership } from "../services/team.service.js";

export interface TeamMembershipWithAccess extends TeamWithMembership {
  access: TeamAccessProjection | null;
}

async function resolveTeamMembership(
  teamId: string,
  userId: string,
): Promise<TeamMembershipWithAccess> {
  const resolved = await teamService.getMembershipAccess(teamId, userId);
  const viewerRole = resolved?.team.members[0]?.role;

  if (!resolved || viewerRole === undefined) {
    throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
  }

  return { team: resolved.team, viewerRole, access: resolved.access };
}

export async function requireTeamMembershipForShellOf(
  teamId: string,
  userId: string,
): Promise<TeamWithMembership> {
  const { team, viewerRole } = await resolveTeamMembership(teamId, userId);
  return { team, viewerRole };
}

export async function requireTeamMembershipForShell(
  c: Context<AppEnv>,
  teamId: string,
): Promise<TeamWithMembership> {
  const user = requireUser(c);
  return requireTeamMembershipForShellOf(teamId, user.id);
}

export async function requireTeamMembershipOf(
  teamId: string,
  userId: string,
): Promise<TeamMembershipWithAccess> {
  const resolved = await resolveTeamMembership(teamId, userId);

  if (!isTeamOwner(resolved.viewerRole)) {
    teamPlanService.assertAccessible(resolved.access);
  }

  return resolved;
}

export async function requireTeamMembership(
  c: Context<AppEnv>,
  teamId: string,
): Promise<TeamMembershipWithAccess> {
  return requireTeamMembershipOf(teamId, requireUser(c).id);
}

export async function requireTeamAdminOf(
  teamId: string,
  userId: string,
): Promise<TeamWithMembership> {
  const resolved = await requireTeamMembershipOf(teamId, userId);

  if (!isTeamAdmin(resolved.viewerRole)) {
    throw new HTTPException(httpStatus.FORBIDDEN, { message: errors.FORBIDDEN });
  }

  return resolved;
}

export async function requireTeamAdmin(
  c: Context<AppEnv>,
  teamId: string,
): Promise<TeamWithMembership> {
  return requireTeamAdminOf(teamId, requireUser(c).id);
}

export async function requireTeamOwnerOf(
  teamId: string,
  userId: string,
): Promise<TeamWithMembership> {
  const resolved = await requireTeamMembershipOf(teamId, userId);

  if (!isTeamOwner(resolved.viewerRole)) {
    throw new HTTPException(httpStatus.FORBIDDEN, { message: errors.FORBIDDEN });
  }

  return resolved;
}

export async function requireTeamOwner(
  c: Context<AppEnv>,
  teamId: string,
): Promise<TeamWithMembership> {
  return requireTeamOwnerOf(teamId, requireUser(c).id);
}
