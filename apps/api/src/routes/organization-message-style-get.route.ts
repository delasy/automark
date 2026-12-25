import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import { MessageStyleResponseSchema } from "@huglead/shared/dtos";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requireOrganizationActionOf } from "../middlewares/organization.middleware.js";
import { messageStyleService } from "../services/index.js";
import {
  invalidRequestResponse,
  OrganizationIdParamsSchema,
  organizationProductMissingResponse,
  organizationRestrictedResponse,
} from "./organization-route-common.js";

export const organizationMessageStyleGetRoute = createRoute({
  method: "get",
  path: "/api/organizations/{organizationId}/messages",
  middleware: [userLimiter(time.TEN_SECONDS, 60)],
  request: { params: OrganizationIdParamsSchema },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: MessageStyleResponseSchema } },
      description: "How messages are written, and how many unsent leads that choice changes",
    },
    [httpStatus.BAD_REQUEST]: invalidRequestResponse,
    [httpStatus.PAYMENT_REQUIRED]: organizationRestrictedResponse,
    [httpStatus.NOT_FOUND]: organizationProductMissingResponse,
  },
});

export const organizationMessageStyleGetHandler: RouteHandler<
  typeof organizationMessageStyleGetRoute,
  AppEnv
> = async (c) => {
  const { organizationId } = c.req.valid("param");
  await requireOrganizationActionOf("readMessages", organizationId, requireUser(c).id);

  return c.json(
    { success: true, data: await messageStyleService.find(organizationId) },
    httpStatus.OK,
  );
};
