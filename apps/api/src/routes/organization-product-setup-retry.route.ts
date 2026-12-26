import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { repositories } from "@huglead/db";
import { errors, httpStatus, time } from "@huglead/shared/constants";
import { SetupRetryResponseSchema } from "@huglead/shared/dtos";
import { HTTPException } from "hono/http-exception";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requirePaidOrganizationActionOf } from "../middlewares/organization.middleware.js";
import {
  invalidRequestResponse,
  organizationAdminOnlyResponse,
  OrganizationIdParamsSchema,
  organizationProductMissingResponse,
  organizationUnpaidResponse,
} from "./organization-route-common.js";

export const organizationProductSetupRetryRoute = createRoute({
  method: "post",
  path: "/api/organizations/{organizationId}/product/setup-retry",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10)],
  request: { params: OrganizationIdParamsSchema },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: SetupRetryResponseSchema } },
      description:
        "Whether a delayed setup was started again, still runs, is finished or was tried too often today",
    },
    [httpStatus.BAD_REQUEST]: invalidRequestResponse,
    [httpStatus.PAYMENT_REQUIRED]: organizationUnpaidResponse,
    [httpStatus.FORBIDDEN]: organizationAdminOnlyResponse,
    [httpStatus.NOT_FOUND]: organizationProductMissingResponse,
  },
});

export const organizationProductSetupRetryHandler: RouteHandler<
  typeof organizationProductSetupRetryRoute,
  AppEnv
> = async (c) => {
  const { organizationId } = c.req.valid("param");
  await requirePaidOrganizationActionOf("changeProduct", organizationId, requireUser(c).id);
  const product = await repositories.product.findByOrganizationId(organizationId);

  if (product === null) {
    throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
  }

  const { retrySetup } = await import("../engine/preview/resume-paid-work.js");

  return c.json({ success: true, data: { status: await retrySetup(product) } }, httpStatus.OK);
};
