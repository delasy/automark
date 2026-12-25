import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import { LeadResponseSchema } from "@huglead/shared/dtos";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import {
  requireDecidableLeadOf,
  requirePaidOrganizationActionOf,
} from "../middlewares/organization.middleware.js";
import { leadService } from "../services/index.js";
import {
  invalidRequestResponse,
  organizationLeadLockedResponse,
  organizationLeadNotFoundResponse,
  OrganizationLeadParamsSchema,
} from "./organization-route-common.js";

const responses = {
  [httpStatus.OK]: {
    content: { "application/json": { schema: LeadResponseSchema } },
    description: "The lead as it was before; one that has moved on is answered unchanged",
  },
  [httpStatus.BAD_REQUEST]: invalidRequestResponse,
  [httpStatus.PAYMENT_REQUIRED]: organizationLeadLockedResponse,
  [httpStatus.NOT_FOUND]: organizationLeadNotFoundResponse,
};

export const organizationLeadsUndoRejectionRoute = createRoute({
  method: "delete",
  path: "/api/organizations/{organizationId}/leads/{leadId}/rejection",
  middleware: [userLimiter(time.ONE_MINUTE, 60)],
  request: { params: OrganizationLeadParamsSchema },
  responses,
});

export const organizationLeadsUndoRejectionHandler: RouteHandler<
  typeof organizationLeadsUndoRejectionRoute,
  AppEnv
> = async (c) => {
  const { leadId, organizationId } = c.req.valid("param");
  const lead = await requireDecidableLeadOf({ leadId, organizationId }, requireUser(c).id);

  return c.json({ success: true, data: await leadService.undoRejection(lead) }, httpStatus.OK);
};

export const organizationLeadsUndoSentRoute = createRoute({
  method: "delete",
  path: "/api/organizations/{organizationId}/leads/{leadId}/sent",
  middleware: [userLimiter(time.ONE_MINUTE, 60)],
  request: { params: OrganizationLeadParamsSchema },
  responses,
});

export const organizationLeadsUndoSentHandler: RouteHandler<
  typeof organizationLeadsUndoSentRoute,
  AppEnv
> = async (c) => {
  const { leadId, organizationId } = c.req.valid("param");
  await requirePaidOrganizationActionOf("decideLeads", organizationId, requireUser(c).id);

  return c.json(
    { success: true, data: await leadService.undoSent(organizationId, leadId) },
    httpStatus.OK,
  );
};
