import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import { LastOrganizationResponseSchema } from "@huglead/shared/dtos";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { organizationService } from "../services/index.js";
import { toViewerOrganizationDto } from "./organization-route-common.js";

export const organizationsLastRoute = createRoute({
  method: "get",
  path: "/api/organizations/last",
  middleware: [userLimiter(time.ONE_SECOND * 5, 30)],
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: LastOrganizationResponseSchema } },
      description:
        "Resolved landing organization for the current user, or null when they have none",
    },
  },
});

export const organizationsLastHandler: RouteHandler<typeof organizationsLastRoute, AppEnv> = async (
  c,
) => {
  const user = requireUser(c);
  const organization = await organizationService.resolveLandingOrganizationWithAccess(user.id);

  if (organization === null) {
    return c.json({ success: true, data: { organization: null } }, httpStatus.OK);
  }

  const data = { organization: toViewerOrganizationDto(organization) };

  return c.json({ success: true, data }, httpStatus.OK);
};
