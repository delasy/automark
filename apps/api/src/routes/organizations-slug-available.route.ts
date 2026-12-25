import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import { SlugAvailableResponseSchema } from "@huglead/shared/dtos";
import { SlugAvailableQuerySchema } from "@huglead/shared/validators";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { organizationService } from "../services/index.js";

export const organizationsSlugAvailableRoute = createRoute({
  method: "get",
  path: "/api/organizations/slug-available",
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

export const organizationsSlugAvailableHandler: RouteHandler<
  typeof organizationsSlugAvailableRoute,
  AppEnv
> = async (c) => {
  requireUser(c);
  const { slug, excludeOrganizationId } = c.req.valid("query");
  const result = await organizationService.checkSlugAvailability(slug, excludeOrganizationId);

  return c.json({ success: true, data: result }, httpStatus.OK);
};
