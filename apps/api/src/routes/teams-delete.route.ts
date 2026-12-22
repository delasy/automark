import { httpStatus, time } from "@automark/shared/constants";
import {
  ErrorResponseSchema,
  SuccessResponseSchema,
  toSuccessResponseDto,
} from "@automark/shared/dtos";
import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requireTeamOwnerOf } from "../middlewares/team.middleware.js";
import { teamService } from "../services/index.js";
import { TeamIdParamsSchema, teamNotFoundResponse } from "./team-route-common.js";

export const teamsDeleteRoute = createRoute({
  method: "delete",
  path: "/api/teams/{teamId}",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10)],
  request: {
    params: TeamIdParamsSchema,
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: SuccessResponseSchema } },
      description: "Team soft-deleted",
    },
    [httpStatus.FORBIDDEN]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Caller is not the team owner",
    },
    [httpStatus.NOT_FOUND]: teamNotFoundResponse,
    [httpStatus.CONFLICT]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "It is the caller's last team",
    },
  },
});

export async function deleteTeam(userId: string, teamId: string): Promise<void> {
  await requireTeamOwnerOf(teamId, userId);
  await teamService.softDelete(teamId, userId);
}

export const teamsDeleteHandler: RouteHandler<typeof teamsDeleteRoute, AppEnv> = async (c) => {
  const user = requireUser(c);
  const { teamId } = c.req.valid("param");

  await deleteTeam(user.id, teamId);

  return c.json(toSuccessResponseDto(), httpStatus.OK);
};
