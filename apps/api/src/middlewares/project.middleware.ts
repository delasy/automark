import { type Product, repositories, type TeamRole } from "@huglead/db";
import { errors, httpStatus } from "@huglead/shared/constants";
import { HTTPException } from "hono/http-exception";
import type { TeamWithMembership } from "../services/team.service.js";
import {
  requireTeamAdminOf,
  requireTeamMembershipOf,
  requireTeamOwnerOf,
} from "./team.middleware.js";

export interface ProjectWithViewer {
  project: Product;
  viewerRole: TeamRole;
}

type TeamGuard = (teamId: string, userId: string) => Promise<TeamWithMembership>;

async function requireProject(
  projectId: string,
  userId: string,
  requireTeam: TeamGuard,
): Promise<ProjectWithViewer> {
  const project = await repositories.product.findById(projectId);

  if (project === null) {
    throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
  }

  const { viewerRole } = await requireTeam(project.teamId, userId);
  return { project, viewerRole };
}

export async function requireProjectMembershipOf(
  projectId: string,
  userId: string,
): Promise<ProjectWithViewer> {
  return requireProject(projectId, userId, requireTeamMembershipOf);
}

export async function requireProjectAdminOf(
  projectId: string,
  userId: string,
): Promise<ProjectWithViewer> {
  return requireProject(projectId, userId, requireTeamAdminOf);
}

export async function requireProjectOwnerOf(
  projectId: string,
  userId: string,
): Promise<ProjectWithViewer> {
  return requireProject(projectId, userId, requireTeamOwnerOf);
}

export async function canOpenProject(projectId: string, userId: string): Promise<boolean> {
  try {
    await requireProjectMembershipOf(projectId, userId);
    return true;
  } catch (err) {
    if (err instanceof HTTPException) {
      return false;
    }

    throw err;
  }
}
