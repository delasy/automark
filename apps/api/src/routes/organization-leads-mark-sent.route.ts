import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import { LeadResponseSchema, MarkLeadSentSchema } from "@huglead/shared/dtos";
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

export const organizationLeadsMarkSentRoute = createRoute({
  method: "put",
  path: "/api/organizations/{organizationId}/leads/{leadId}/sent",
  middleware: [userLimiter(time.ONE_MINUTE, 60)],
  request: {
    params: OrganizationLeadParamsSchema,
    body: {
      content: { "application/json": { schema: MarkLeadSentSchema } },
      required: true,
    },
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: LeadResponseSchema } },
      description: "The lead, contacted; one that was not ready any more is answered unchanged",
    },
    [httpStatus.BAD_REQUEST]: invalidRequestResponse,
    [httpStatus.PAYMENT_REQUIRED]: organizationUnpaidResponse,
    [httpStatus.NOT_FOUND]: organizationLeadNotFoundResponse,
  },
});

export const organizationLeadsMarkSentHandler: RouteHandler<
  typeof organizationLeadsMarkSentRoute,
  AppEnv
> = async (c) => {
  const { leadId, organizationId } = c.req.valid("param");
  const { channel } = c.req.valid("json");
  await requirePaidOrganizationActionOf("decideLeads", organizationId, requireUser(c).id);

  return c.json(
    { success: true, data: await leadService.markSent(organizationId, leadId, channel) },
    httpStatus.OK,
  );
};
