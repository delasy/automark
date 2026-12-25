import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import { OrganizationResponseSchema } from "@huglead/shared/dtos";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { organizationService } from "../services/index.js";
import { toViewerOrganizationDto } from "./organization-route-common.js";

export const organizationsEnsureRoute = createRoute({
  method: "post",
  path: "/api/organizations/ensure",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10)],
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: OrganizationResponseSchema } },
      description:
        "The organization the current user already belongs to, or the one created for them",
    },
  },
});

export const organizationsEnsureHandler: RouteHandler<
  typeof organizationsEnsureRoute,
  AppEnv
> = async (c) => {
  const user = requireUser(c);
  const organization = await organizationService.ensureForUser(user.id, user.name);

  return c.json({ success: true, data: toViewerOrganizationDto(organization) }, httpStatus.OK);
};
