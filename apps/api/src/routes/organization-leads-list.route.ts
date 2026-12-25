import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import { LeadListResponseSchema, LeadStatusSchema } from "@huglead/shared/dtos";
import * as z from "zod";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requirePaidOrganizationActionOf } from "../middlewares/organization.middleware.js";
import { leadService } from "../services/index.js";
import {
  invalidRequestResponse,
  OrganizationIdParamsSchema,
  organizationNotFoundResponse,
  organizationUnpaidResponse,
} from "./organization-route-common.js";

export const organizationLeadsListRoute = createRoute({
  method: "get",
  path: "/api/organizations/{organizationId}/leads",
  middleware: [userLimiter(time.TEN_SECONDS, 60)],
  request: {
    params: OrganizationIdParamsSchema,
    query: z.object({
      page: z.coerce.number().int().positive().default(1),
      status: LeadStatusSchema.optional(),
    }),
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: LeadListResponseSchema } },
      description:
        "One page of leads, best score first; without a status, all but rejected and hidden ones",
    },
    [httpStatus.BAD_REQUEST]: invalidRequestResponse,
    [httpStatus.PAYMENT_REQUIRED]: organizationUnpaidResponse,
    [httpStatus.NOT_FOUND]: organizationNotFoundResponse,
  },
});

export const organizationLeadsListHandler: RouteHandler<
  typeof organizationLeadsListRoute,
  AppEnv
> = async (c) => {
  const { organizationId } = c.req.valid("param");
  const { page, status = null } = c.req.valid("query");
  await requirePaidOrganizationActionOf("readLeads", organizationId, requireUser(c).id);

  return c.json(
    { success: true, data: await leadService.list({ organizationId, page, status }) },
    httpStatus.OK,
  );
};
