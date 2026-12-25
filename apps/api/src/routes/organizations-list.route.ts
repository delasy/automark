import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import { OrganizationListResponseSchema } from "@huglead/shared/dtos";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { organizationService } from "../services/index.js";
import { toViewerOrganizationDto } from "./organization-route-common.js";

export const organizationsListRoute = createRoute({
  method: "get",
  path: "/api/organizations",
  middleware: [userLimiter(time.ONE_SECOND * 5, 30)],
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: OrganizationListResponseSchema } },
      description: "Organizations the current user is a member of",
    },
  },
});

export const organizationsListHandler: RouteHandler<typeof organizationsListRoute, AppEnv> = async (
  c,
) => {
  const user = requireUser(c);
  const { lastOrganization, organizations } =
    await organizationService.listWithAccessAndLastOrganizationForUser(user.id);

  const data = organizations.map(toViewerOrganizationDto);

  return c.json(
    { success: true, data, lastOrganizationId: lastOrganization?.id ?? null },
    httpStatus.OK,
  );
};
