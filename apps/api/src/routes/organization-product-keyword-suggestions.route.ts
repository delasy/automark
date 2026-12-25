import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import { KeywordSuggestionsResponseSchema } from "@huglead/shared/dtos";
import { keepAlive } from "../lib/background.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { keywordIdeasService } from "../services/index.js";
import {
  invalidRequestResponse,
  organizationAdminOnlyResponse,
  OrganizationIdParamsSchema,
  organizationNotFoundResponse,
  organizationRestrictedResponse,
  toViewerProductDto,
  withLoggedRefusal,
} from "./organization-route-common.js";
import { requireSetupRequest } from "./organization-setup-request.js";

export const organizationProductKeywordSuggestionsRoute = createRoute({
  method: "post",
  path: "/api/organizations/{organizationId}/product/keyword-suggestions",
  middleware: [userLimiter(time.ONE_MINUTE, 10)],
  request: { params: OrganizationIdParamsSchema },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: KeywordSuggestionsResponseSchema } },
      description:
        "The product with its new keyword suggestions, or the reason why none were looked for",
    },
    [httpStatus.BAD_REQUEST]: invalidRequestResponse,
    [httpStatus.PAYMENT_REQUIRED]: organizationRestrictedResponse,
    [httpStatus.FORBIDDEN]: organizationAdminOnlyResponse,
    [httpStatus.NOT_FOUND]: organizationNotFoundResponse,
  },
});

export const organizationProductKeywordSuggestionsHandler: RouteHandler<
  typeof organizationProductKeywordSuggestionsRoute,
  AppEnv
> = async (c) => {
  const { organizationId } = c.req.valid("param");
  const request = await requireSetupRequest(c, organizationId);
  const outcome = withLoggedRefusal(await keepAlive(keywordIdeasService.suggest(request)));
  const data =
    outcome.status === "found"
      ? { ...outcome, product: toViewerProductDto(outcome.product) }
      : outcome;

  return c.json({ success: true, data }, httpStatus.OK);
};
