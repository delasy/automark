import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import { CompanySearchResponseSchema } from "@huglead/shared/dtos";
import { CompanySearchQuerySchema } from "@huglead/shared/validators";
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

export const organizationCompaniesSearchRoute = createRoute({
  method: "get",
  path: "/api/organizations/{organizationId}/companies",
  middleware: [userLimiter(time.ONE_MINUTE, 30)],
  request: { params: OrganizationIdParamsSchema, query: CompanySearchQuerySchema },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: CompanySearchResponseSchema } },
      description: "The companies on LinkedIn with that name, or the reason why none were searched",
    },
    [httpStatus.BAD_REQUEST]: invalidRequestResponse,
    [httpStatus.PAYMENT_REQUIRED]: organizationRestrictedResponse,
    [httpStatus.FORBIDDEN]: organizationAdminOnlyResponse,
    [httpStatus.NOT_FOUND]: organizationNotFoundResponse,
  },
});

export const organizationCompaniesSearchHandler: RouteHandler<
  typeof organizationCompaniesSearchRoute,
  AppEnv
> = async (c) => {
  const { organizationId } = c.req.valid("param");
  const { query } = c.req.valid("query");
  const request = await requireSetupRequest(c, organizationId);
  const data = withLoggedRefusal(await keepAlive(companySearchService.search(request, query)));

  return c.json({ success: true, data }, httpStatus.OK);
};
