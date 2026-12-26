import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import { LeadCountResponseSchema } from "@huglead/shared/dtos";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requireOrganizationActionOf } from "../middlewares/organization.middleware.js";
import { leadService } from "../services/index.js";
import {
  invalidRequestResponse,
  OrganizationIdParamsSchema,
  organizationNotFoundResponse,
  organizationRestrictedResponse,
} from "./organization-route-common.js";

export const organizationLeadsCountRoute = createRoute({
  method: "get",
  path: "/api/organizations/{organizationId}/leads/count",
  middleware: [userLimiter(time.TEN_SECONDS, 60)],
  request: { params: OrganizationIdParamsSchema },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: LeadCountResponseSchema } },
      description: "How many leads nobody has written to yet",
    },
    [httpStatus.BAD_REQUEST]: invalidRequestResponse,
    [httpStatus.PAYMENT_REQUIRED]: organizationRestrictedResponse,
    [httpStatus.NOT_FOUND]: organizationNotFoundResponse,
  },
});

export const organizationLeadsCountHandler: RouteHandler<
  typeof organizationLeadsCountRoute,
  AppEnv
> = async (c) => {
  const { organizationId } = c.req.valid("param");
  await requireOrganizationActionOf("readLeads", organizationId, requireUser(c).id);

  return c.json(
    { success: true, data: { count: await leadService.countWaiting(organizationId) } },
    httpStatus.OK,
  );
};
