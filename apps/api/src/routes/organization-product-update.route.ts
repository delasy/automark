import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import {
  ErrorResponseSchema,
  ProductResponseSchema,
  toProductDto,
  type ProductDto,
} from "@huglead/shared/dtos";
import { UpdateProductBodySchema, type UpdateProductBody } from "@huglead/shared/validators";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requireOrganizationAdminOf } from "../middlewares/organization.middleware.js";
import { productService } from "../services/index.js";
import {
  organizationAdminOnlyResponse,
  OrganizationIdParamsSchema,
  organizationRestrictedResponse,
} from "./organization-route-common.js";

export const organizationProductUpdateRoute = createRoute({
  method: "patch",
  path: "/api/organizations/{organizationId}/product",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10)],
  request: {
    params: OrganizationIdParamsSchema,
    body: {
      content: { "application/json": { schema: UpdateProductBodySchema } },
      required: true,
    },
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: ProductResponseSchema } },
      description: "Updated product",
    },
    [httpStatus.BAD_REQUEST]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description:
        "Invalid request, or a website that is not public (`WEBSITE_NOT_PUBLIC`) or was not " +
        "found (`WEBSITE_NOT_FOUND`)",
    },
    [httpStatus.PAYMENT_REQUIRED]: {
      ...organizationRestrictedResponse,
      description:
        "The organization has no active subscription, and the caller is not its owner or changes " +
        "the website before the first payment",
    },
    [httpStatus.FORBIDDEN]: organizationAdminOnlyResponse,
    [httpStatus.NOT_FOUND]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description:
        "Organization not found, caller is not a member, or the organization has no product",
    },
    [httpStatus.CONFLICT]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description:
        "Profile being built (`PRODUCT_BUILDING`), or website of another product of the organization " +
        "(`PRODUCT_WEBSITE_TAKEN`)",
    },
  },
});

export async function updateOrganizationProduct(
  userId: string,
  organizationId: string,
  body: UpdateProductBody,
): Promise<ProductDto> {
  await requireOrganizationAdminOf(organizationId, userId);

  return toProductDto(await productService.updateOldestOfOrganization(organizationId, body));
}

export const organizationProductUpdateHandler: RouteHandler<
  typeof organizationProductUpdateRoute,
  AppEnv
> = async (c) => {
  const { organizationId } = c.req.valid("param");
  const data = await updateOrganizationProduct(
    requireUser(c).id,
    organizationId,
    c.req.valid("json"),
  );

  return c.json({ success: true, data }, httpStatus.OK);
};
