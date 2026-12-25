import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import { ProfileDraftResponseSchema } from "@huglead/shared/dtos";
import { WriteProfileDraftBodySchema } from "@huglead/shared/validators";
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

export const organizationProductProfileDraftRoute = createRoute({
  method: "post",
  path: "/api/organizations/{organizationId}/product/profile-draft",
  middleware: [userLimiter(time.ONE_MINUTE, 10)],
  request: {
    params: OrganizationIdParamsSchema,
    body: {
      content: { "application/json": { schema: WriteProfileDraftBodySchema } },
      required: true,
    },
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: ProfileDraftResponseSchema } },
      description:
        "A company profile written from the website, which is not stored, or the reason why none was written",
    },
    [httpStatus.BAD_REQUEST]: invalidRequestResponse,
    [httpStatus.PAYMENT_REQUIRED]: organizationRestrictedResponse,
    [httpStatus.FORBIDDEN]: organizationAdminOnlyResponse,
    [httpStatus.NOT_FOUND]: organizationNotFoundResponse,
  },
});

export const organizationProductProfileDraftHandler: RouteHandler<
  typeof organizationProductProfileDraftRoute,
  AppEnv
> = async (c) => {
  const { organizationId } = c.req.valid("param");
  const { description } = c.req.valid("json");
  const request = await requireSetupRequest(c, organizationId);
  const data = withLoggedRefusal(
    await keepAlive(productDraftService.writeProfile(request, description)),
  );

  return c.json({ success: true, data }, httpStatus.OK);
};
