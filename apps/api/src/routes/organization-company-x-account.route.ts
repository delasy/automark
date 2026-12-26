import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import { CompanyXAccountResponseSchema } from "@huglead/shared/dtos";
import { CompanyXAccountQuerySchema } from "@huglead/shared/validators";
import { keepAlive } from "../lib/background.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { companySearchService } from "../services/index.js";
import {
  invalidRequestResponse,
  organizationAdminOnlyResponse,
  OrganizationIdParamsSchema,
  organizationNotFoundResponse,
  organizationRestrictedResponse,
  withLoggedRefusal,
} from "./organization-route-common.js";
import { requireSetupRequest } from "./organization-setup-request.js";

export const organizationCompanyXAccountRoute = createRoute({
  method: "get",
  path: "/api/organizations/{organizationId}/companies/x-account",
  middleware: [userLimiter(time.ONE_MINUTE, 30)],
  request: { params: OrganizationIdParamsSchema, query: CompanyXAccountQuerySchema },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: CompanyXAccountResponseSchema } },
      description:
        "The X account of that company, null when none was found, or the reason why it was not looked up",
    },
    [httpStatus.BAD_REQUEST]: invalidRequestResponse,
    [httpStatus.PAYMENT_REQUIRED]: organizationRestrictedResponse,
    [httpStatus.FORBIDDEN]: organizationAdminOnlyResponse,
    [httpStatus.NOT_FOUND]: organizationNotFoundResponse,
  },
});

export const organizationCompanyXAccountHandler: RouteHandler<
  typeof organizationCompanyXAccountRoute,
  AppEnv
> = async (c) => {
  const { organizationId } = c.req.valid("param");
  const { domain = null, linkedinUrl = null, name } = c.req.valid("query");
  const request = await requireSetupRequest(c, organizationId);
  const data = withLoggedRefusal(
    await keepAlive(companySearchService.findXAccount(request, { domain, linkedinUrl, name })),
  );

  return c.json({ success: true, data }, httpStatus.OK);
};
