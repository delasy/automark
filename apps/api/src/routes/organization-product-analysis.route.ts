import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import {
  type ProductAnalysisDto,
  ProductAnalysisResponseSchema,
  toProductDto,
} from "@huglead/shared/dtos";
import { StartAnalysisBodySchema } from "@huglead/shared/validators";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { clientIp, userLimiter } from "../middlewares/limiter.middleware.js";
import { requireOrganizationOwner } from "../middlewares/organization.middleware.js";
import { previewService } from "../services/index.js";
import type { AnalysisOutcome } from "../services/preview.service.js";
import {
  invalidRequestResponse,
  OrganizationIdParamsSchema,
  organizationNotFoundResponse,
  organizationOwnerOnlyResponse,
} from "./organization-route-common.js";

export const organizationProductAnalysisRoute = createRoute({
  method: "post",
  path: "/api/organizations/{organizationId}/product/analysis",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10)],
  request: {
    params: OrganizationIdParamsSchema,
    body: {
      content: { "application/json": { schema: StartAnalysisBodySchema } },
      required: true,
    },
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: ProductAnalysisResponseSchema } },
      description:
        "The product being described from its website, or the reason why the analysis did not start",
    },
    [httpStatus.BAD_REQUEST]: invalidRequestResponse,
    [httpStatus.FORBIDDEN]: organizationOwnerOnlyResponse,
    [httpStatus.NOT_FOUND]: organizationNotFoundResponse,
  },
});

function toProductAnalysisDto(outcome: AnalysisOutcome): ProductAnalysisDto {
  return outcome.status === "started"
    ? { status: outcome.status, product: toProductDto(outcome.product) }
    : outcome;
}

export const organizationProductAnalysisHandler: RouteHandler<
  typeof organizationProductAnalysisRoute,
  AppEnv
> = async (c) => {
  const { organizationId } = c.req.valid("param");
  await requireOrganizationOwner(c, organizationId);

  const outcome = await previewService.startAnalysis({
    ipAddress: clientIp(c),
    organizationId,
    step: "website",
    user: requireUser(c),
    website: c.req.valid("json").website,
  });

  return c.json({ success: true, data: toProductAnalysisDto(outcome) }, httpStatus.OK);
};
