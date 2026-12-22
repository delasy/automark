import { httpStatus, time } from "@automark/shared/constants";
import { TeamMembershipResponseSchema } from "@automark/shared/dtos";
import { TeamMembershipQuerySchema } from "@automark/shared/validators";
import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { teamService } from "../services/index.js";

export const teamsMembershipRoute = createRoute({
  method: "get",
  path: "/api/teams/membership",
  middleware: [userLimiter(time.ONE_SECOND * 5, 30)],
  request: {
    query: TeamMembershipQuerySchema,
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: TeamMembershipResponseSchema } },
      description: "Whether the current user belongs to the team with the slug",
    },
  },
});

export const teamsMembershipHandler: RouteHandler<typeof teamsMembershipRoute, AppEnv> = async (
  c,
) => {
  const user = requireUser(c);
  const { slug } = c.req.valid("query");
  const member = await teamService.isMemberBySlug(slug, user.id);

  return c.json({ success: true, data: { member } }, httpStatus.OK);
};
