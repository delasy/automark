import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import type { OrganizationPlanDto } from "@huglead/shared/dtos";
import {
  ErrorResponseSchema,
  OrganizationPaymentMethodLinkResponseSchema,
  OrganizationPlanCheckoutResponseSchema,
  OrganizationPlanResponseSchema,
  toOrganizationPlanDto,
} from "@huglead/shared/dtos";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { addRequestLineFields } from "../lib/request-timing.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import {
  requireOrganizationAdminOf,
  requireOrganizationOwner,
} from "../middlewares/organization.middleware.js";
import type { OrganizationPlanBillingService } from "../services/organization-plan-billing.service.js";
import type { OrganizationPlanService } from "../services/organization-plan.service.js";
import { isOrganizationOwner } from "../services/organization.service.js";
import {
  OrganizationIdParamsSchema,
  organizationNotFoundResponse,
} from "./organization-route-common.js";

export interface OrganizationPlanRouteDeps {
  organizationPlanService: Pick<OrganizationPlanService, "getPlanView">;
  organizationPlanBillingService: Pick<
    OrganizationPlanBillingService,
    "cancel" | "createCheckout" | "getPaymentMethodLink" | "undoCancel"
  >;
}

const forbiddenResponse = {
  content: { "application/json": { schema: ErrorResponseSchema } },
  description: "Caller is not an organization owner or admin",
} as const;

const ownerForbiddenResponse = {
  content: { "application/json": { schema: ErrorResponseSchema } },
  description: "Caller is not the organization owner",
} as const;

const providerUnavailableResponse = {
  content: { "application/json": { schema: ErrorResponseSchema } },
  description: "Payment provider unavailable",
} as const;

const noSubscriptionResponse = {
  content: { "application/json": { schema: ErrorResponseSchema } },
  description:
    "Organization not found, caller is not a member, the organization has no subscription, or the subscription " +
    "is billed to a Paddle customer other than the caller",
} as const;

async function toPlanView(
  deps: OrganizationPlanRouteDeps,
  organizationId: string,
  canManage: boolean,
): Promise<OrganizationPlanDto> {
  return toOrganizationPlanDto(
    await deps.organizationPlanService.getPlanView(organizationId),
    canManage,
  );
}

export const organizationPlanGetRoute = createRoute({
  method: "get",
  path: "/api/organizations/{organizationId}/subscription",
  middleware: [userLimiter(time.ONE_MINUTE, 60, { failClosed: true })],
  request: { params: OrganizationIdParamsSchema },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: OrganizationPlanResponseSchema } },
      description:
        "Access state, subscription status, current period and scheduled cancellation. " +
        "`canManage` is true only for the owner; admins read it read-only.",
    },
    [httpStatus.FORBIDDEN]: forbiddenResponse,
    [httpStatus.NOT_FOUND]: organizationNotFoundResponse,
  },
});

export function makeOrganizationPlanGetHandler(
  deps: OrganizationPlanRouteDeps,
): RouteHandler<typeof organizationPlanGetRoute, AppEnv> {
  return async (c) => {
    const { organizationId } = c.req.valid("param");
    addRequestLineFields({ organizationId });
    const data = await getOrganizationPlan(deps, requireUser(c).id, organizationId);

    return c.json({ success: true as const, data }, httpStatus.OK);
  };
}

export async function getOrganizationPlan(
  deps: OrganizationPlanRouteDeps,
  userId: string,
  organizationId: string,
): Promise<OrganizationPlanDto> {
  const { viewerRole } = await requireOrganizationAdminOf(organizationId, userId);

  return toPlanView(deps, organizationId, isOrganizationOwner(viewerRole));
}

export const organizationPlanCheckoutRoute = createRoute({
  method: "post",
  path: "/api/organizations/{organizationId}/subscription/checkout",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10, { failClosed: true })],
  request: { params: OrganizationIdParamsSchema },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: OrganizationPlanCheckoutResponseSchema } },
      description:
        "Paddle transaction created and the organization's earlier unpaid ones canceled; open the inline " +
        "checkout with the returned id. It charges the first month at once.",
    },
    [httpStatus.BAD_REQUEST]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Organization has no billing address (`BILLING_ADDRESS_REQUIRED`)",
    },
    [httpStatus.FORBIDDEN]: ownerForbiddenResponse,
    [httpStatus.NOT_FOUND]: organizationNotFoundResponse,
    [httpStatus.CONFLICT]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description:
        "Organization already has a live subscription (`CONFLICT`), an earlier checkout is paid but has " +
        "not reached the organization's record yet (`SUBSCRIPTION_CONFIRMING`), or its payment is still " +
        "in progress and may fail (`PAYMENT_IN_PROGRESS`)",
    },
    [httpStatus.BAD_GATEWAY]: providerUnavailableResponse,
  },
});

export function makeOrganizationPlanCheckoutHandler(
  deps: OrganizationPlanRouteDeps,
): RouteHandler<typeof organizationPlanCheckoutRoute, AppEnv> {
  return async (c) => {
    const { organizationId } = c.req.valid("param");
    addRequestLineFields({ organizationId });
    await requireOrganizationOwner(c, organizationId);
    const { id, email, name } = requireUser(c);

    const data = await deps.organizationPlanBillingService.createCheckout(organizationId, {
      id,
      email,
      name,
    });
    return c.json({ success: true as const, data }, httpStatus.OK);
  };
}

export const organizationPlanCancelRoute = createRoute({
  method: "delete",
  path: "/api/organizations/{organizationId}/subscription",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10, { failClosed: true })],
  request: { params: OrganizationIdParamsSchema },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: OrganizationPlanResponseSchema } },
      description:
        "Cancellation scheduled with Paddle for the end of the paid period; the organization keeps " +
        "access until then.",
    },
    [httpStatus.FORBIDDEN]: ownerForbiddenResponse,
    [httpStatus.NOT_FOUND]: noSubscriptionResponse,
    [httpStatus.CONFLICT]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Subscription is paused or canceled, or its cancellation is already scheduled",
    },
    [httpStatus.BAD_GATEWAY]: providerUnavailableResponse,
  },
});

export function makeOrganizationPlanCancelHandler(
  deps: OrganizationPlanRouteDeps,
): RouteHandler<typeof organizationPlanCancelRoute, AppEnv> {
  return async (c) => {
    const { organizationId } = c.req.valid("param");
    addRequestLineFields({ organizationId });
    await requireOrganizationOwner(c, organizationId);

    await deps.organizationPlanBillingService.cancel(organizationId);
    return c.json(
      { success: true as const, data: await toPlanView(deps, organizationId, true) },
      httpStatus.OK,
    );
  };
}

export const organizationPlanPendingCancelRoute = createRoute({
  method: "delete",
  path: "/api/organizations/{organizationId}/subscription/pending",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10, { failClosed: true })],
  request: { params: OrganizationIdParamsSchema },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: OrganizationPlanResponseSchema } },
      description: "Scheduled cancellation removed in Paddle; the subscription keeps renewing.",
    },
    [httpStatus.FORBIDDEN]: ownerForbiddenResponse,
    [httpStatus.NOT_FOUND]: noSubscriptionResponse,
    [httpStatus.CONFLICT]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Subscription is paused or canceled, or no cancellation is scheduled",
    },
    [httpStatus.BAD_GATEWAY]: providerUnavailableResponse,
  },
});

export function makeOrganizationPlanPendingCancelHandler(
  deps: OrganizationPlanRouteDeps,
): RouteHandler<typeof organizationPlanPendingCancelRoute, AppEnv> {
  return async (c) => {
    const { organizationId } = c.req.valid("param");
    addRequestLineFields({ organizationId });
    await requireOrganizationOwner(c, organizationId);

    await deps.organizationPlanBillingService.undoCancel(organizationId);
    return c.json(
      { success: true as const, data: await toPlanView(deps, organizationId, true) },
      httpStatus.OK,
    );
  };
}

export const organizationPlanPaymentMethodRoute = createRoute({
  method: "post",
  path: "/api/organizations/{organizationId}/subscription/payment-method",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10, { failClosed: true })],
  request: { params: OrganizationIdParamsSchema },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: OrganizationPaymentMethodLinkResponseSchema } },
      description:
        "Short-lived link to the card charged for this organization's subscription, minted only for the " +
        "caller's own Paddle customer.",
    },
    [httpStatus.FORBIDDEN]: ownerForbiddenResponse,
    [httpStatus.NOT_FOUND]: noSubscriptionResponse,
    [httpStatus.CONFLICT]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Subscription is paused, which only support can resume",
    },
    [httpStatus.BAD_GATEWAY]: providerUnavailableResponse,
  },
});

export function makeOrganizationPlanPaymentMethodHandler(
  deps: OrganizationPlanRouteDeps,
): RouteHandler<typeof organizationPlanPaymentMethodRoute, AppEnv> {
  return async (c) => {
    const { organizationId } = c.req.valid("param");
    addRequestLineFields({ organizationId });
    await requireOrganizationOwner(c, organizationId);
    const caller = requireUser(c);

    const data = await deps.organizationPlanBillingService.getPaymentMethodLink(
      organizationId,
      caller.id,
    );
    return c.json({ success: true as const, data }, httpStatus.OK);
  };
}
