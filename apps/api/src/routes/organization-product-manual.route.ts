import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import { ErrorResponseSchema, ProductResponseSchema } from "@huglead/shared/dtos";
import { StartManualProfileBodySchema } from "@huglead/shared/validators";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requireOrganizationOwner } from "../middlewares/organization.middleware.js";
import { productService } from "../services/index.js";
import {
  OrganizationIdParamsSchema,
  organizationNotFoundResponse,
  organizationOwnerOnlyResponse,
  toViewerProductDto,
} from "./organization-route-common.js";

export const organizationProductManualRoute = createRoute({
  method: "post",
  path: "/api/organizations/{organizationId}/product/manual",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10)],
  request: {
    params: OrganizationIdParamsSchema,
    body: {
      content: { "application/json": { schema: StartManualProfileBodySchema } },
      required: true,
    },
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: ProductResponseSchema } },
      description: "The product, ready to be filled in by hand; a running analysis is stopped",
    },
    [httpStatus.BAD_REQUEST]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Invalid request, or a website that is not public (`WEBSITE_NOT_PUBLIC`)",
    },
    [httpStatus.FORBIDDEN]: organizationOwnerOnlyResponse,
    [httpStatus.NOT_FOUND]: organizationNotFoundResponse,
    [httpStatus.CONFLICT]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "The organization has a subscription, a finished product or a lead preview",
    },
  },
});

export const organizationProductManualHandler: RouteHandler<
  typeof organizationProductManualRoute,
  AppEnv
> = async (c) => {
  const { organizationId } = c.req.valid("param");
  await requireOrganizationOwner(c, organizationId);

  const product = await productService.startManually(organizationId, c.req.valid("json").website);

  return c.json({ success: true, data: toViewerProductDto(product) }, httpStatus.OK);
};
