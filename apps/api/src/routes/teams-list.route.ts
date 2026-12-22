import { httpStatus, time } from "@automark/shared/constants";
import { TeamListResponseSchema } from "@automark/shared/dtos";
import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { teamService } from "../services/index.js";
import { toViewerTeamDto } from "./team-route-common.js";

export const teamsListRoute = createRoute({
  method: "get",
  path: "/api/teams",
  middleware: [userLimiter(time.ONE_SECOND * 5, 30)],
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: TeamListResponseSchema } },
      description: "Teams the current user is a member of",
    },
  },
});

export const teamsListHandler: RouteHandler<typeof teamsListRoute, AppEnv> = async (c) => {
  const user = requireUser(c);
  const { lastTeam, teams } = await teamService.listWithAccessAndLastTeamForUser(user.id);

  const data = teams.map(toViewerTeamDto);

  return c.json({ success: true, data, lastTeamId: lastTeam?.id ?? null }, httpStatus.OK);
};
