import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import type { TeamWithViewerAccess } from "@huglead/db";
import { httpStatus, time } from "@huglead/shared/constants";
import { ProjectListResponseSchema, toProjectDto, type ProjectDto } from "@huglead/shared/dtos";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { projectService, teamPlanService, teamService } from "../services/index.js";
import { isTeamOwner } from "../services/team.service.js";
import { resolveViewerRole } from "./team-route-common.js";

export const projectsListRoute = createRoute({
  method: "get",
  path: "/api/projects",
  middleware: [userLimiter(time.ONE_SECOND * 5, 30)],
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: ProjectListResponseSchema } },
      description: "Projects the current user can open, by team and then oldest first",
    },
  },
});

function canOpenTeam(team: TeamWithViewerAccess): boolean {
  return (
    isTeamOwner(resolveViewerRole(team)) || teamPlanService.resolveAccessState(team) === "normal"
  );
}

export async function listProjects(userId: string): Promise<ProjectDto[]> {
  const { teams } = await teamService.listWithAccessAndLastTeamForUser(userId);
  const openTeams = teams.filter(canOpenTeam);
  const projects = await projectService.listByTeamIds(openTeams.map(({ id }) => id));
  const byTeam = Map.groupBy(projects, ({ teamId }) => teamId);

  return openTeams.flatMap((team) =>
    (byTeam.get(team.id) ?? []).map((project) => toProjectDto(project, resolveViewerRole(team))),
  );
}

export const projectsListHandler: RouteHandler<typeof projectsListRoute, AppEnv> = async (c) => {
  const data = await listProjects(requireUser(c).id);

  return c.json({ success: true, data }, httpStatus.OK);
};
