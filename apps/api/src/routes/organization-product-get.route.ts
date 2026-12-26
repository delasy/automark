import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { repositories } from "@huglead/db";
import { httpStatus, time } from "@huglead/shared/constants";
import {
  ErrorResponseSchema,
  OrganizationProductResponseSchema,
  type ProductDto,
} from "@huglead/shared/dtos";
import { isSetupDelayed } from "../engine/preview/setup-failure.js";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requireOrganizationActionOf } from "../middlewares/organization.middleware.js";
import {
  OrganizationIdParamsSchema,
  organizationNotFoundResponse,
  organizationRestrictedResponse,
  toViewerProductDto,
} from "./organization-route-common.js";

export const organizationProductGetRoute = createRoute({
  method: "get",
  path: "/api/organizations/{organizationId}/product",
  middleware: [userLimiter(time.ONE_SECOND * 5, 30)],
  request: {
    params: OrganizationIdParamsSchema,
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: OrganizationProductResponseSchema } },
      description: "The organization's product, or null when it has none",
    },
    [httpStatus.BAD_REQUEST]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Invalid request",
    },
    [httpStatus.PAYMENT_REQUIRED]: organizationRestrictedResponse,
    [httpStatus.NOT_FOUND]: organizationNotFoundResponse,
  },
});

export async function getOrganizationProduct(
  userId: string,
  organizationId: string,
): Promise<ProductDto | null> {
  await requireOrganizationActionOf("readProduct", organizationId, userId);
  const product = await repositories.product.findByOrganizationId(organizationId);

  return product === null ? null : toViewerProductDto(product, await isSetupDelayed(product));
}

export const organizationProductGetHandler: RouteHandler<
  typeof organizationProductGetRoute,
  AppEnv
> = async (c) => {
  const { organizationId } = c.req.valid("param");
  const data = await getOrganizationProduct(requireUser(c).id, organizationId);

  return c.json({ success: true, data }, httpStatus.OK);
};
