import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import { TeamResponseSchema } from "@huglead/shared/dtos";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { teamService } from "../services/index.js";
import { toViewerTeamDto } from "./team-route-common.js";

export const teamsEnsureRoute = createRoute({
  method: "post",
  path: "/api/teams/ensure",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10)],
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: TeamResponseSchema } },
      description: "The team the current user already belongs to, or the one created for them",
    },
  },
});

export const teamsEnsureHandler: RouteHandler<typeof teamsEnsureRoute, AppEnv> = async (c) => {
  const user = requireUser(c);
  const team = await teamService.ensureForUser(user.id, user.name);

  return c.json({ success: true, data: toViewerTeamDto(team) }, httpStatus.OK);
};
