import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import { ErrorResponseSchema, OrganizationResponseSchema } from "@huglead/shared/dtos";
import { StartOrganizationBodySchema } from "@huglead/shared/validators";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { organizationService } from "../services/index.js";
import { toViewerOrganizationDto } from "./organization-route-common.js";

export const organizationsStartRoute = createRoute({
  method: "post",
  path: "/api/organizations/onboarding",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10)],
  request: {
    body: {
      content: { "application/json": { schema: StartOrganizationBodySchema } },
      required: true,
    },
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: OrganizationResponseSchema } },
      description: "The caller's new organization, or the one an earlier request with this id made",
    },
    [httpStatus.BAD_REQUEST]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description:
        "Invalid request, or a website that is not public (`WEBSITE_NOT_PUBLIC`) or was not " +
        "found (`WEBSITE_NOT_FOUND`)",
    },
    [httpStatus.CONFLICT]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "The caller may not have another organization (`ORGANIZATION_LIMIT_REACHED`)",
    },
  },
});

export const organizationsStartHandler: RouteHandler<
  typeof organizationsStartRoute,
  AppEnv
> = async (c) => {
  const organization = await organizationService.startForUser(
    requireUser(c).id,
    c.req.valid("json"),
  );

  return c.json({ success: true, data: toViewerOrganizationDto(organization) }, httpStatus.OK);
};
