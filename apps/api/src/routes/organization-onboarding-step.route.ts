import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import {
  ErrorResponseSchema,
  SuccessResponseSchema,
  toSuccessResponseDto,
} from "@huglead/shared/dtos";
import { SaveOnboardingStepBodySchema } from "@huglead/shared/validators";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requireOrganizationOwner } from "../middlewares/organization.middleware.js";
import { productService } from "../services/index.js";
import {
  OrganizationIdParamsSchema,
  organizationNotFoundResponse,
  organizationOwnerOnlyResponse,
} from "./organization-route-common.js";

export const organizationOnboardingStepRoute = createRoute({
  method: "put",
  path: "/api/organizations/{organizationId}/onboarding-step",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10)],
  request: {
    params: OrganizationIdParamsSchema,
    body: {
      content: { "application/json": { schema: SaveOnboardingStepBodySchema } },
      required: true,
    },
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: SuccessResponseSchema } },
      description: "Step saved, or nothing to save because the organization is not in onboarding",
    },
    [httpStatus.BAD_REQUEST]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Invalid request",
    },
    [httpStatus.FORBIDDEN]: organizationOwnerOnlyResponse,
    [httpStatus.NOT_FOUND]: organizationNotFoundResponse,
    [httpStatus.CONFLICT]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Nothing saved, because the stored step is no longer the one the page has seen",
    },
  },
});

export const organizationOnboardingStepHandler: RouteHandler<
  typeof organizationOnboardingStepRoute,
  AppEnv
> = async (c) => {
  const { organizationId } = c.req.valid("param");
  await requireOrganizationOwner(c, organizationId);
  await productService.saveOnboardingStep(organizationId, c.req.valid("json"));

  return c.json(toSuccessResponseDto(), httpStatus.OK);
};
