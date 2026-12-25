import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import {
  ErrorResponseSchema,
  TeamResponseSchema,
  toTeamDto,
  type TeamDto,
} from "@huglead/shared/dtos";
import { UpdateTeamBodySchema, type UpdateTeamBody } from "@huglead/shared/validators";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requireTeamAdminOf } from "../middlewares/team.middleware.js";
import { teamPlanService, teamService } from "../services/index.js";
import { TeamIdParamsSchema, teamLogoUrl, teamNotFoundResponse } from "./team-route-common.js";

export const teamsUpdateRoute = createRoute({
  method: "patch",
  path: "/api/teams/{teamId}",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10)],
  request: {
    params: TeamIdParamsSchema,
    body: {
      content: { "application/json": { schema: UpdateTeamBodySchema } },
      required: true,
    },
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: TeamResponseSchema } },
      description: "Updated team",
    },
    [httpStatus.BAD_REQUEST]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Invalid request",
    },
    [httpStatus.FORBIDDEN]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Caller is not a team owner or admin",
    },
    [httpStatus.NOT_FOUND]: teamNotFoundResponse,
    [httpStatus.CONFLICT]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Slug taken or reserved",
    },
  },
});

export async function updateTeam(
  userId: string,
  teamId: string,
  body: UpdateTeamBody,
): Promise<TeamDto> {
  const { viewerRole } = await requireTeamAdminOf(teamId, userId);
  const team = await teamService.update(teamId, body);
  const { accessState, status } = await teamPlanService.getPlanView(teamId);
  const onboardingRequired = viewerRole === "owner" && status === null;

  return toTeamDto(team, viewerRole, accessState, onboardingRequired, teamLogoUrl(team));
}

export const teamsUpdateHandler: RouteHandler<typeof teamsUpdateRoute, AppEnv> = async (c) => {
  const { teamId } = c.req.valid("param");
  const data = await updateTeam(requireUser(c).id, teamId, c.req.valid("json"));

  return c.json({ success: true, data }, httpStatus.OK);
};
