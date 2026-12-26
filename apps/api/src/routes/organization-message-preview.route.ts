import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import { ErrorResponseSchema, MessagePreviewResponseSchema } from "@huglead/shared/dtos";
import { PreviewMessageTemplateBodySchema } from "@huglead/shared/validators";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requirePaidOrganizationActionOf } from "../middlewares/organization.middleware.js";
import { messageStyleService } from "../services/index.js";
import {
  invalidRequestResponse,
  organizationAdminOnlyResponse,
  OrganizationIdParamsSchema,
  organizationUnpaidResponse,
} from "./organization-route-common.js";

export const organizationMessagePreviewRoute = createRoute({
  method: "post",
  path: "/api/organizations/{organizationId}/messages/preview",
  middleware: [userLimiter(time.TEN_SECONDS, 50)],
  request: {
    params: OrganizationIdParamsSchema,
    body: {
      content: { "application/json": { schema: PreviewMessageTemplateBodySchema } },
      required: true,
    },
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: MessagePreviewResponseSchema } },
      description:
        "What this text gives the unsent leads, and the messages of one of them. Saves nothing",
    },
    [httpStatus.BAD_REQUEST]: invalidRequestResponse,
    [httpStatus.PAYMENT_REQUIRED]: organizationUnpaidResponse,
    [httpStatus.FORBIDDEN]: organizationAdminOnlyResponse,
    [httpStatus.NOT_FOUND]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description:
        "Lead or organization not found, caller is not a member, or the organization has no product",
    },
  },
});

export const organizationMessagePreviewHandler: RouteHandler<
  typeof organizationMessagePreviewRoute,
  AppEnv
> = async (c) => {
  const { organizationId } = c.req.valid("param");
  await requirePaidOrganizationActionOf("changeMessages", organizationId, requireUser(c).id);

  return c.json(
    { success: true, data: await messageStyleService.preview(organizationId, c.req.valid("json")) },
    httpStatus.OK,
  );
};
