import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import { TargetingDraftResponseSchema } from "@huglead/shared/dtos";
import { keepAlive } from "../lib/background.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { productDraftService } from "../services/index.js";
import {
  invalidRequestResponse,
  organizationAdminOnlyResponse,
  OrganizationIdParamsSchema,
  organizationNotFoundResponse,
  organizationRestrictedResponse,
  withLoggedRefusal,
} from "./organization-route-common.js";
import { requireSetupRequest } from "./organization-setup-request.js";

export const organizationProductTargetingDraftRoute = createRoute({
  method: "post",
  path: "/api/organizations/{organizationId}/product/targeting-draft",
  middleware: [userLimiter(time.ONE_MINUTE, 10)],
  request: { params: OrganizationIdParamsSchema },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: TargetingDraftResponseSchema } },
      description:
        "Whom to look for, written from the profile and not stored, or the reason why it was not written",
    },
    [httpStatus.BAD_REQUEST]: invalidRequestResponse,
    [httpStatus.PAYMENT_REQUIRED]: organizationRestrictedResponse,
    [httpStatus.FORBIDDEN]: organizationAdminOnlyResponse,
    [httpStatus.NOT_FOUND]: organizationNotFoundResponse,
  },
});

export const organizationProductTargetingDraftHandler: RouteHandler<
  typeof organizationProductTargetingDraftRoute,
  AppEnv
> = async (c) => {
  const { organizationId } = c.req.valid("param");
  const request = await requireSetupRequest(c, organizationId);
  const data = withLoggedRefusal(await keepAlive(productDraftService.writeTargets(request)));

  return c.json({ success: true, data }, httpStatus.OK);
};
