import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import { OrganizationMembershipResponseSchema } from "@huglead/shared/dtos";
import { OrganizationMembershipQuerySchema } from "@huglead/shared/validators";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { organizationService } from "../services/index.js";

export const organizationsMembershipRoute = createRoute({
  method: "get",
  path: "/api/organizations/membership",
  middleware: [userLimiter(time.ONE_SECOND * 5, 30)],
  request: {
    query: OrganizationMembershipQuerySchema,
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: OrganizationMembershipResponseSchema } },
      description: "Whether the current user belongs to the organization with the slug",
    },
  },
});

export const organizationsMembershipHandler: RouteHandler<
  typeof organizationsMembershipRoute,
  AppEnv
> = async (c) => {
  const user = requireUser(c);
  const { slug } = c.req.valid("query");
  const member = await organizationService.isMemberBySlug(slug, user.id);

  return c.json({ success: true, data: { member } }, httpStatus.OK);
};
