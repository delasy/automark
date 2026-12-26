import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import {
  BillingAddressResponseSchema,
  BillingResponseSchema,
  ErrorResponseSchema,
  toBillingAddressDto,
  toBillingDto,
} from "@huglead/shared/dtos";
import { UpdateBillingAddressBodySchema } from "@huglead/shared/validators";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { addRequestLineFields } from "../lib/request-timing.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import {
  requireOrganizationActionOf,
  requireOrganizationAdmin,
} from "../middlewares/organization.middleware.js";
import type { OrganizationBillingService } from "../services/organization-billing.service.js";
import {
  OrganizationIdParamsSchema,
  organizationNotFoundResponse,
} from "./organization-route-common.js";

export interface OrganizationBillingRouteDeps {
  organizationBillingService: OrganizationBillingService;
}

const forbiddenResponse = {
  content: { "application/json": { schema: ErrorResponseSchema } },
  description: "Caller is not an organization owner or admin",
} as const;

export const organizationBillingGetRoute = createRoute({
  method: "get",
  path: "/api/organizations/{organizationId}/billing",
  middleware: [userLimiter(time.ONE_MINUTE, 60, { failClosed: true })],
  request: { params: OrganizationIdParamsSchema },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: BillingResponseSchema } },
      description: "Organization billing: address",
    },
    [httpStatus.FORBIDDEN]: forbiddenResponse,
    [httpStatus.NOT_FOUND]: organizationNotFoundResponse,
  },
});

export function makeOrganizationBillingGetHandler(
  deps: OrganizationBillingRouteDeps,
): RouteHandler<typeof organizationBillingGetRoute, AppEnv> {
  return async (c) => {
    const { organizationId } = c.req.valid("param");
    addRequestLineFields({ organizationId });
    await requireOrganizationActionOf("readBilling", organizationId, requireUser(c).id);

    const billing = await deps.organizationBillingService.getBilling(organizationId);
    return c.json({ success: true as const, data: toBillingDto(billing) }, httpStatus.OK);
  };
}

export const organizationBillingAddressUpdateRoute = createRoute({
  method: "put",
  path: "/api/organizations/{organizationId}/billing/address",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10, { failClosed: true })],
  request: {
    params: OrganizationIdParamsSchema,
    body: {
      content: { "application/json": { schema: UpdateBillingAddressBodySchema } },
      required: true,
    },
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: BillingAddressResponseSchema } },
      description: "Updated billing address",
    },
    [httpStatus.BAD_REQUEST]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Invalid address",
    },
    [httpStatus.FORBIDDEN]: forbiddenResponse,
    [httpStatus.NOT_FOUND]: organizationNotFoundResponse,
    [httpStatus.BAD_GATEWAY]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Payment provider unavailable",
    },
  },
});

export function makeOrganizationBillingAddressUpdateHandler(
  deps: OrganizationBillingRouteDeps,
): RouteHandler<typeof organizationBillingAddressUpdateRoute, AppEnv> {
  return async (c) => {
    const { organizationId } = c.req.valid("param");
    const body = c.req.valid("json");

    addRequestLineFields({ organizationId });
    await requireOrganizationAdmin(c, organizationId);

    const address = await deps.organizationBillingService.upsertAddress(organizationId, body);
    return c.json({ success: true as const, data: toBillingAddressDto(address) }, httpStatus.OK);
  };
}
