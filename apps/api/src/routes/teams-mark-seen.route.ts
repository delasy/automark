import { httpStatus, time } from "@automark/shared/constants";
import { SuccessResponseSchema, toSuccessResponseDto } from "@automark/shared/dtos";
import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requireTeamMembershipForShell } from "../middlewares/team.middleware.js";
import { teamService } from "../services/index.js";
import { TeamIdParamsSchema, teamNotFoundResponse } from "./team-route-common.js";

export const teamsMarkSeenRoute = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/seen",
  middleware: [userLimiter(time.ONE_SECOND * 5, 60)],
  request: {
    params: TeamIdParamsSchema,
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: SuccessResponseSchema } },
      description: "Last-seen team recorded",
    },
    [httpStatus.NOT_FOUND]: teamNotFoundResponse,
  },
});

export const teamsMarkSeenHandler: RouteHandler<typeof teamsMarkSeenRoute, AppEnv> = async (c) => {
  const user = requireUser(c);
  const { teamId } = c.req.valid("param");
  const { team } = await requireTeamMembershipForShell(c, teamId);

  await teamService.recordLastSeen(user.id, team.id);
  return c.json(toSuccessResponseDto(), httpStatus.OK);
};
