import { httpStatus, time } from "@automark/shared/constants";
import { LastTeamResponseSchema } from "@automark/shared/dtos";
import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { teamService } from "../services/index.js";
import { toViewerTeamDto } from "./team-route-common.js";

export const teamsLastRoute = createRoute({
  method: "get",
  path: "/api/teams/last",
  middleware: [userLimiter(time.ONE_SECOND * 5, 30)],
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: LastTeamResponseSchema } },
      description: "Resolved landing team for the current user, or null when they have none",
    },
  },
});

export const teamsLastHandler: RouteHandler<typeof teamsLastRoute, AppEnv> = async (c) => {
  const user = requireUser(c);
  const team = await teamService.resolveLandingTeamWithAccess(user.id);

  if (team === null) {
    return c.json({ success: true, data: { team: null } }, httpStatus.OK);
  }

  const data = { team: toViewerTeamDto(team) };

  return c.json({ success: true, data }, httpStatus.OK);
};
