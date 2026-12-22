import { httpStatus, time } from "@automark/shared/constants";
import { SlugAvailableResponseSchema } from "@automark/shared/dtos";
import { SlugAvailableQuerySchema } from "@automark/shared/validators";
import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { teamService } from "../services/index.js";

export const teamsSlugAvailableRoute = createRoute({
  method: "get",
  path: "/api/teams/slug-available",
  middleware: [userLimiter(time.ONE_SECOND * 5, 60)],
  request: {
    query: SlugAvailableQuerySchema,
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: SlugAvailableResponseSchema } },
      description: "Whether the slug is available, with a reason when not",
    },
  },
});

export const teamsSlugAvailableHandler: RouteHandler<
  typeof teamsSlugAvailableRoute,
  AppEnv
> = async (c) => {
  requireUser(c);
  const { slug, excludeTeamId } = c.req.valid("query");
  const result = await teamService.checkSlugAvailability(slug, excludeTeamId);

  return c.json({ success: true, data: result }, httpStatus.OK);
};
