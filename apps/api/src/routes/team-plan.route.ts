import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import type { TeamPlanDto } from "@huglead/shared/dtos";
import {
  ErrorResponseSchema,
  TeamPaymentMethodLinkResponseSchema,
  TeamPlanCheckoutResponseSchema,
  TeamPlanResponseSchema,
  toTeamPlanDto,
} from "@huglead/shared/dtos";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { addRequestLineFields } from "../lib/request-timing.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requireTeamAdminOf, requireTeamOwner } from "../middlewares/team.middleware.js";
import type { TeamPlanBillingService } from "../services/team-plan-billing.service.js";
import type { TeamPlanService } from "../services/team-plan.service.js";
import { isTeamOwner } from "../services/team.service.js";
import { TeamIdParamsSchema, teamNotFoundResponse } from "./team-route-common.js";

export interface TeamPlanRouteDeps {
  teamPlanService: Pick<TeamPlanService, "getPlanView">;
  teamPlanBillingService: Pick<
    TeamPlanBillingService,
    "cancel" | "createCheckout" | "getPaymentMethodLink" | "undoCancel"
  >;
}

const forbiddenResponse = {
  content: { "application/json": { schema: ErrorResponseSchema } },
  description: "Caller is not a team owner or admin",
} as const;

const ownerForbiddenResponse = {
  content: { "application/json": { schema: ErrorResponseSchema } },
  description: "Caller is not the team owner",
} as const;

const providerUnavailableResponse = {
  content: { "application/json": { schema: ErrorResponseSchema } },
  description: "Payment provider unavailable",
} as const;

const noSubscriptionResponse = {
  content: { "application/json": { schema: ErrorResponseSchema } },
  description:
    "Team not found, caller is not a member, the team has no subscription, or the subscription " +
    "is billed to a Paddle customer other than the caller",
} as const;

async function toPlanView(
  deps: TeamPlanRouteDeps,
  teamId: string,
  canManage: boolean,
): Promise<TeamPlanDto> {
  return toTeamPlanDto(await deps.teamPlanService.getPlanView(teamId), canManage);
}

export const teamPlanGetRoute = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/subscription",
  middleware: [userLimiter(time.ONE_MINUTE, 60, { failClosed: true })],
  request: { params: TeamIdParamsSchema },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: TeamPlanResponseSchema } },
      description:
        "Access state, subscription status, current period and scheduled cancellation. " +
        "`canManage` is true only for the owner; admins read it read-only.",
    },
    [httpStatus.FORBIDDEN]: forbiddenResponse,
    [httpStatus.NOT_FOUND]: teamNotFoundResponse,
  },
});

export function makeTeamPlanGetHandler(
  deps: TeamPlanRouteDeps,
): RouteHandler<typeof teamPlanGetRoute, AppEnv> {
  return async (c) => {
    const { teamId } = c.req.valid("param");
    addRequestLineFields({ teamId });
    const data = await getTeamPlan(deps, requireUser(c).id, teamId);

    return c.json({ success: true as const, data }, httpStatus.OK);
  };
}

export async function getTeamPlan(
  deps: TeamPlanRouteDeps,
  userId: string,
  teamId: string,
): Promise<TeamPlanDto> {
  const { viewerRole } = await requireTeamAdminOf(teamId, userId);

  return toPlanView(deps, teamId, isTeamOwner(viewerRole));
}

export const teamPlanCheckoutRoute = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/subscription/checkout",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10, { failClosed: true })],
  request: { params: TeamIdParamsSchema },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: TeamPlanCheckoutResponseSchema } },
      description:
        "Paddle transaction created and the team's earlier unpaid ones canceled; open the inline " +
        "checkout with the returned id. It charges the first month at once.",
    },
    [httpStatus.BAD_REQUEST]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Team has no billing address (`BILLING_ADDRESS_REQUIRED`)",
    },
    [httpStatus.FORBIDDEN]: ownerForbiddenResponse,
    [httpStatus.NOT_FOUND]: teamNotFoundResponse,
    [httpStatus.CONFLICT]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description:
        "Team already has a live subscription (`CONFLICT`), an earlier checkout is paid but has " +
        "not reached the team's record yet (`SUBSCRIPTION_CONFIRMING`), or its payment is still " +
        "in progress and may fail (`PAYMENT_IN_PROGRESS`)",
    },
    [httpStatus.BAD_GATEWAY]: providerUnavailableResponse,
  },
});

export function makeTeamPlanCheckoutHandler(
  deps: TeamPlanRouteDeps,
): RouteHandler<typeof teamPlanCheckoutRoute, AppEnv> {
  return async (c) => {
    const { teamId } = c.req.valid("param");
    addRequestLineFields({ teamId });
    await requireTeamOwner(c, teamId);
    const { id, email, name } = requireUser(c);

    const data = await deps.teamPlanBillingService.createCheckout(teamId, { id, email, name });
    return c.json({ success: true as const, data }, httpStatus.OK);
  };
}

export const teamPlanCancelRoute = createRoute({
  method: "delete",
  path: "/api/teams/{teamId}/subscription",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10, { failClosed: true })],
  request: { params: TeamIdParamsSchema },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: TeamPlanResponseSchema } },
      description:
        "Cancellation scheduled with Paddle for the end of the paid period; the team keeps " +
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

export function makeTeamPlanCancelHandler(
  deps: TeamPlanRouteDeps,
): RouteHandler<typeof teamPlanCancelRoute, AppEnv> {
  return async (c) => {
    const { teamId } = c.req.valid("param");
    addRequestLineFields({ teamId });
    await requireTeamOwner(c, teamId);

    await deps.teamPlanBillingService.cancel(teamId);
    return c.json(
      { success: true as const, data: await toPlanView(deps, teamId, true) },
      httpStatus.OK,
    );
  };
}

export const teamPlanPendingCancelRoute = createRoute({
  method: "delete",
  path: "/api/teams/{teamId}/subscription/pending",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10, { failClosed: true })],
  request: { params: TeamIdParamsSchema },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: TeamPlanResponseSchema } },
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

export function makeTeamPlanPendingCancelHandler(
  deps: TeamPlanRouteDeps,
): RouteHandler<typeof teamPlanPendingCancelRoute, AppEnv> {
  return async (c) => {
    const { teamId } = c.req.valid("param");
    addRequestLineFields({ teamId });
    await requireTeamOwner(c, teamId);

    await deps.teamPlanBillingService.undoCancel(teamId);
    return c.json(
      { success: true as const, data: await toPlanView(deps, teamId, true) },
      httpStatus.OK,
    );
  };
}

export const teamPlanPaymentMethodRoute = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/subscription/payment-method",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10, { failClosed: true })],
  request: { params: TeamIdParamsSchema },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: TeamPaymentMethodLinkResponseSchema } },
      description:
        "Short-lived link to the card charged for this team's subscription, minted only for the " +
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

export function makeTeamPlanPaymentMethodHandler(
  deps: TeamPlanRouteDeps,
): RouteHandler<typeof teamPlanPaymentMethodRoute, AppEnv> {
  return async (c) => {
    const { teamId } = c.req.valid("param");
    addRequestLineFields({ teamId });
    await requireTeamOwner(c, teamId);
    const caller = requireUser(c);

    const data = await deps.teamPlanBillingService.getPaymentMethodLink(teamId, caller.id);
    return c.json({ success: true as const, data }, httpStatus.OK);
  };
}
