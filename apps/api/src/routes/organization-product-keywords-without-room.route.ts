import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { repositories } from "@huglead/db";
import { httpStatus, time } from "@huglead/shared/constants";
import { ErrorResponseSchema, KeywordsWithoutRoomResponseSchema } from "@huglead/shared/dtos";
import { keywordsWithoutRoom } from "../engine/profile/keyword-room.js";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requirePaidOrganizationActionOf } from "../middlewares/organization.middleware.js";
import {
  OrganizationIdParamsSchema,
  organizationNotFoundResponse,
  organizationRestrictedResponse,
} from "./organization-route-common.js";

export const organizationProductKeywordsWithoutRoomRoute = createRoute({
  method: "get",
  path: "/api/organizations/{organizationId}/product/keywords-without-room",
  middleware: [userLimiter(time.ONE_SECOND * 5, 30)],
  request: {
    params: OrganizationIdParamsSchema,
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: KeywordsWithoutRoomResponseSchema } },
      description: "The keywords that are not searched for on a source, which has no room left",
    },
    [httpStatus.BAD_REQUEST]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Invalid request",
    },
    [httpStatus.PAYMENT_REQUIRED]: organizationRestrictedResponse,
    [httpStatus.NOT_FOUND]: organizationNotFoundResponse,
  },
});

export const organizationProductKeywordsWithoutRoomHandler: RouteHandler<
  typeof organizationProductKeywordsWithoutRoomRoute,
  AppEnv
> = async (c) => {
  const { organizationId } = c.req.valid("param");
  await requirePaidOrganizationActionOf("readProduct", organizationId, requireUser(c).id);
  const product = await repositories.product.findByOrganizationId(organizationId);
  const data =
    product?.status === "ready"
      ? await keywordsWithoutRoom(
          product,
          await repositories.productQuery.listByProductId(product.id),
        )
      : [];

  return c.json({ success: true as const, data }, httpStatus.OK);
};
