import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import { LeadResponseSchema, RejectLeadSchema } from "@huglead/shared/dtos";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requireDecidableLeadOf } from "../middlewares/organization.middleware.js";
import { leadService } from "../services/index.js";
import {
  invalidRequestResponse,
  organizationLeadLockedResponse,
  organizationLeadNotFoundResponse,
  OrganizationLeadParamsSchema,
} from "./organization-route-common.js";

export const organizationLeadsRejectRoute = createRoute({
  method: "put",
  path: "/api/organizations/{organizationId}/leads/{leadId}/rejection",
  middleware: [userLimiter(time.ONE_MINUTE, 60)],
  request: {
    params: OrganizationLeadParamsSchema,
    body: {
      content: { "application/json": { schema: RejectLeadSchema } },
      required: true,
    },
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: LeadResponseSchema } },
      description: "The lead, rejected with this reason; null takes an earlier reason away",
    },
    [httpStatus.BAD_REQUEST]: invalidRequestResponse,
    [httpStatus.PAYMENT_REQUIRED]: organizationLeadLockedResponse,
    [httpStatus.NOT_FOUND]: organizationLeadNotFoundResponse,
  },
});

export const organizationLeadsRejectHandler: RouteHandler<
  typeof organizationLeadsRejectRoute,
  AppEnv
> = async (c) => {
  const { leadId, organizationId } = c.req.valid("param");
  const { reason } = c.req.valid("json");
  const lead = await requireDecidableLeadOf({ leadId, organizationId }, requireUser(c).id);

  return c.json({ success: true, data: await leadService.reject(lead, reason) }, httpStatus.OK);
};
