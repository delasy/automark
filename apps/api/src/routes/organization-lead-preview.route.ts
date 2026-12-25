import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import { LeadPreviewResponseSchema, LeadPreviewStartResponseSchema } from "@huglead/shared/dtos";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { clientIp, userLimiter } from "../middlewares/limiter.middleware.js";
import { requirePreviewOwner } from "../middlewares/organization.middleware.js";
import { leadPreviewService, previewService } from "../services/index.js";
import {
  invalidRequestResponse,
  OrganizationIdParamsSchema,
  organizationNotFoundResponse,
  organizationOwnerOnlyResponse,
  organizationRestrictedResponse,
  withLoggedRefusal,
} from "./organization-route-common.js";

const path = "/api/organizations/{organizationId}/preview";

const refusals = {
  [httpStatus.BAD_REQUEST]: invalidRequestResponse,
  [httpStatus.PAYMENT_REQUIRED]: organizationRestrictedResponse,
  [httpStatus.FORBIDDEN]: organizationOwnerOnlyResponse,
  [httpStatus.NOT_FOUND]: organizationNotFoundResponse,
};

export const organizationLeadPreviewGetRoute = createRoute({
  method: "get",
  path,
  middleware: [userLimiter(time.ONE_MINUTE, 60)],
  request: { params: OrganizationIdParamsSchema },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: LeadPreviewResponseSchema } },
      description: "The leads found before payment and how far the search is; null without one",
    },
    ...refusals,
  },
});

export const organizationLeadPreviewGetHandler: RouteHandler<
  typeof organizationLeadPreviewGetRoute,
  AppEnv
> = async (c) => {
  const { organizationId } = c.req.valid("param");
  await requirePreviewOwner(c, organizationId);

  return c.json(
    { success: true, data: await leadPreviewService.find(organizationId) },
    httpStatus.OK,
  );
};

export const organizationLeadPreviewStartRoute = createRoute({
  method: "post",
  path,
  middleware: [userLimiter(time.TEN_SECONDS, 10)],
  request: { params: OrganizationIdParamsSchema },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: LeadPreviewStartResponseSchema } },
      description: "The preview is running, or the reason why it did not start",
    },
    ...refusals,
  },
});

export const organizationLeadPreviewStartHandler: RouteHandler<
  typeof organizationLeadPreviewStartRoute,
  AppEnv
> = async (c) => {
  const { organizationId } = c.req.valid("param");
  await requirePreviewOwner(c, organizationId);

  const outcome = withLoggedRefusal(
    await previewService.startPreview({
      ipAddress: clientIp(c),
      organizationId,
      user: requireUser(c),
    }),
  );

  return c.json(
    {
      success: true,
      data: outcome.status === "started" ? { status: outcome.status } : outcome,
    },
    httpStatus.OK,
  );
};
