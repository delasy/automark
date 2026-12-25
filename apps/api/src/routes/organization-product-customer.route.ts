import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import { ProductAnalysisResponseSchema } from "@huglead/shared/dtos";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { clientIp, userLimiter } from "../middlewares/limiter.middleware.js";
import { requireOrganizationOwner } from "../middlewares/organization.middleware.js";
import { previewService } from "../services/index.js";
import {
  invalidRequestResponse,
  OrganizationIdParamsSchema,
  organizationNotFoundResponse,
  organizationOwnerOnlyResponse,
  toProductAnalysisDto,
} from "./organization-route-common.js";

export const organizationProductCustomerRoute = createRoute({
  method: "post",
  path: "/api/organizations/{organizationId}/product/customer",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10)],
  request: { params: OrganizationIdParamsSchema },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: ProductAnalysisResponseSchema } },
      description:
        "The product whose ideal customer is being worked out, or already is, or the reason why that did not start",
    },
    [httpStatus.BAD_REQUEST]: invalidRequestResponse,
    [httpStatus.FORBIDDEN]: organizationOwnerOnlyResponse,
    [httpStatus.NOT_FOUND]: organizationNotFoundResponse,
  },
});

export const organizationProductCustomerHandler: RouteHandler<
  typeof organizationProductCustomerRoute,
  AppEnv
> = async (c) => {
  const { organizationId } = c.req.valid("param");
  await requireOrganizationOwner(c, organizationId);

  const outcome = await previewService.startCustomer({
    ipAddress: clientIp(c),
    organizationId,
    user: requireUser(c),
  });

  return c.json({ success: true, data: toProductAnalysisDto(outcome) }, httpStatus.OK);
};
