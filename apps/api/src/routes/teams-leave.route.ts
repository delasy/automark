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
import { requireTeamMembershipForShellOf } from "../middlewares/team.middleware.js";
import { teamRosterService } from "../services/index.js";
import { TeamIdParamsSchema, teamNotFoundResponse } from "./team-route-common.js";

export const teamsLeaveRoute = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/leave",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10)],
  request: {
    params: TeamIdParamsSchema,
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: SuccessResponseSchema } },
      description: "Caller left the team",
    },
    [httpStatus.FORBIDDEN]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "The owner cannot leave the team",
    },
    [httpStatus.NOT_FOUND]: teamNotFoundResponse,
  },
});

export async function leaveTeam(userId: string, teamId: string): Promise<void> {
  await requireTeamMembershipForShellOf(teamId, userId);
  await teamRosterService.leave(teamId, userId);
}

export const teamsLeaveHandler: RouteHandler<typeof teamsLeaveRoute, AppEnv> = async (c) => {
  const { teamId } = c.req.valid("param");
  const user = requireUser(c);

  await leaveTeam(user.id, teamId);

  return c.json(toSuccessResponseDto(), httpStatus.OK);
};
