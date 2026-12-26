import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import { LeadResponseSchema } from "@huglead/shared/dtos";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requirePaidOrganizationActionOf } from "../middlewares/organization.middleware.js";
import { leadService } from "../services/index.js";
import {
  invalidRequestResponse,
  organizationLeadNotFoundResponse,
  OrganizationLeadParamsSchema,
  organizationUnpaidResponse,
} from "./organization-route-common.js";

export const organizationLeadsGetRoute = createRoute({
  method: "get",
  path: "/api/organizations/{organizationId}/leads/{leadId}",
  middleware: [userLimiter(time.TEN_SECONDS, 60)],
  request: { params: OrganizationLeadParamsSchema },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: LeadResponseSchema } },
      description: "One lead with its signals, company facts and suggested messages",
    },
    [httpStatus.BAD_REQUEST]: invalidRequestResponse,
    [httpStatus.PAYMENT_REQUIRED]: organizationUnpaidResponse,
    [httpStatus.NOT_FOUND]: organizationLeadNotFoundResponse,
  },
});

export const organizationLeadsGetHandler: RouteHandler<
  typeof organizationLeadsGetRoute,
  AppEnv
> = async (c) => {
  const { leadId, organizationId } = c.req.valid("param");
  await requirePaidOrganizationActionOf("readLeads", organizationId, requireUser(c).id);

  return c.json(
    { success: true, data: await leadService.find(organizationId, leadId) },
    httpStatus.OK,
  );
};
