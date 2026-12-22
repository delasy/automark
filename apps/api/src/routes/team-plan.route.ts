import { httpStatus, time } from "@automark/shared/constants";
import type { SelfServePlanPricesDto, TeamPlanDto } from "@automark/shared/dtos";
import {
  ErrorResponseSchema,
  TeamPaymentMethodLinkResponseSchema,
  TeamPlanCheckoutResponseSchema,
  TeamPlanResponseSchema,
  toTeamPlanDto,
} from "@automark/shared/dtos";
import type {
  ChangeTeamBillingIntervalBody,
  ChangeTeamPlanBody,
  SelectOnboardingPlanBody,
  TeamPlanCheckoutBody,
} from "@automark/shared/validators";
import {
  ChangeTeamBillingIntervalBodySchema,
  ChangeTeamPlanBodySchema,
  SelectOnboardingPlanBodySchema,
  TeamPlanCheckoutBodySchema,
} from "@automark/shared/validators";
import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import type { Context, Input } from "hono";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { addRequestLineFields } from "../lib/request-timing.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requireTeamAdminOf, requireTeamOwner } from "../middlewares/team.middleware.js";
import type { TeamPlanBillingService } from "../services/team-plan-billing.service.js";
import type { TeamPlanService } from "../services/team-plan.service.js";
import { isTeamOwner } from "../services/team.service.js";
import {
  makePaddleCheckoutHandler,
  paddleCheckoutOkDescription,
} from "./paddle-checkout-route-common.js";
import { TeamIdParamsSchema, teamNotFoundResponse } from "./team-route-common.js";

export interface TeamPlanRouteDeps {
  teamPlanService: Pick<TeamPlanService, "getEntitlements" | "setOnboardingPlan">;
  teamPlanBillingService: Pick<
    TeamPlanBillingService,
    | "cancel"
    | "changeInterval"
    | "changePlan"
    | "clearPendingChange"
    | "createCheckout"
    | "getPaymentMethodLink"
  >;
  getPlanPrices: () => Promise<SelfServePlanPricesDto>;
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

const paymentDeclinedResponse = {
  content: { "application/json": { schema: ErrorResponseSchema } },
  description:
    "The card on file declined the charge (`PAYMENT_DECLINED`). Nothing changed and nothing was " +
    "charged; update the payment method, then try again.",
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
  const [entitlements, prices] = await Promise.all([
    deps.teamPlanService.getEntitlements(teamId),
    deps.getPlanPrices(),
  ]);

  return toTeamPlanDto(entitlements, canManage, prices);
}

async function toOwnerPlanView(deps: TeamPlanRouteDeps, teamId: string): Promise<TeamPlanDto> {
  return toPlanView(deps, teamId, true);
}

interface TeamPlanMutationInput<TBody> extends Input {
  in: { param: { teamId: string }; json: TBody };
  out: { param: { teamId: string }; json: TBody };
}

function makeTeamPlanMutationHandler<TBody>(
  deps: TeamPlanRouteDeps,
  apply: (teamId: string, body: TBody) => Promise<void>,
) {
  return async (c: Context<AppEnv, string, TeamPlanMutationInput<TBody>>) => {
    const { teamId } = c.req.valid("param");
    const body = c.req.valid("json");

    addRequestLineFields({ teamId });
    await requireTeamOwner(c, teamId);

    await apply(teamId, body);
    return c.json(
      { success: true as const, data: await toOwnerPlanView(deps, teamId) },
      httpStatus.OK,
    );
  };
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
        "Team plan: plan, status, member count, resolved limits, billing cycle, current period " +
        "end, pending changes, whether the owner can still start the 7-day trial, and monthly " +
        "and annual prices. `canManage` is true only for the owner; admins read it read-only.",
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
  request: {
    params: TeamIdParamsSchema,
    body: {
      content: { "application/json": { schema: TeamPlanCheckoutBodySchema } },
      required: true,
    },
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: TeamPlanCheckoutResponseSchema } },
      description:
        `${paddleCheckoutOkDescription}. The transaction bills the plan on the chosen cycle: ` +
        "with the 7-day trial while the owner has not used theirs, else at once.",
    },
    [httpStatus.BAD_REQUEST]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Unknown plan or interval, or team has no billing address",
    },
    [httpStatus.FORBIDDEN]: ownerForbiddenResponse,
    [httpStatus.NOT_FOUND]: teamNotFoundResponse,
    [httpStatus.CONFLICT]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description:
        "Team already subscribed, or it has more members than the plan allows " +
        "(`PLAN_MEMBER_CAP_EXCEEDED`)",
    },
    [httpStatus.BAD_GATEWAY]: providerUnavailableResponse,
  },
});

export function makeTeamPlanCheckoutHandler(
  deps: TeamPlanRouteDeps,
): RouteHandler<typeof teamPlanCheckoutRoute, AppEnv> {
  return makePaddleCheckoutHandler({
    guard: requireTeamOwner,
    start: (teamId, body: TeamPlanCheckoutBody, buyer) =>
      deps.teamPlanBillingService.createCheckout(
        teamId,
        { plan: body.plan, interval: body.interval },
        buyer,
      ),
  });
}

export const teamPlanOnboardingSelectRoute = createRoute({
  method: "put",
  path: "/api/teams/{teamId}/subscription/onboarding-plan",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10, { failClosed: true })],
  request: {
    params: TeamIdParamsSchema,
    body: {
      content: { "application/json": { schema: SelectOnboardingPlanBodySchema } },
      required: true,
    },
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: TeamPlanResponseSchema } },
      description:
        "Plan and billing cycle picked during onboarding, stored on the team so an abandoned " +
        "setup resumes on the billing-address step with both. Nothing is charged and no Paddle " +
        "checkout is created here.",
    },
    [httpStatus.FORBIDDEN]: ownerForbiddenResponse,
    [httpStatus.NOT_FOUND]: teamNotFoundResponse,
    [httpStatus.CONFLICT]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Team already has a subscription, so its plan is owned by Paddle",
    },
  },
});

export function makeTeamPlanOnboardingSelectHandler(
  deps: TeamPlanRouteDeps,
): RouteHandler<typeof teamPlanOnboardingSelectRoute, AppEnv> {
  return makeTeamPlanMutationHandler(deps, (teamId, body: SelectOnboardingPlanBody) =>
    deps.teamPlanService.setOnboardingPlan(teamId, body.plan, body.interval),
  );
}

export const teamPlanChangeRoute = createRoute({
  method: "patch",
  path: "/api/teams/{teamId}/subscription/plan",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10, { failClosed: true })],
  request: {
    params: TeamIdParamsSchema,
    body: {
      content: { "application/json": { schema: ChangeTeamPlanBodySchema } },
      required: true,
    },
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: TeamPlanResponseSchema } },
      description:
        "Plan changed on the current billing cycle. During a trial either direction applies " +
        "immediately without billing and keeps the original trial end. After the trial an " +
        "upgrade applies immediately (prorated) and a downgrade is scheduled for the end of the " +
        "current billing cycle.",
    },
    [httpStatus.PAYMENT_REQUIRED]: paymentDeclinedResponse,
    [httpStatus.FORBIDDEN]: ownerForbiddenResponse,
    [httpStatus.NOT_FOUND]: noSubscriptionResponse,
    [httpStatus.CONFLICT]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description:
        "Team is already on that plan, the subscription is not self-serve, a downgrade or " +
        "trial-time change targets a plan the team doesn't fit, a scheduled downgrade counting " +
        "pending invites toward the member cap (`PLAN_MEMBER_CAP_EXCEEDED`), or a change is " +
        "already scheduled (`PENDING_CHANGE_SCHEDULED`, clear it first)",
    },
    [httpStatus.BAD_GATEWAY]: providerUnavailableResponse,
  },
});

export function makeTeamPlanChangeHandler(
  deps: TeamPlanRouteDeps,
): RouteHandler<typeof teamPlanChangeRoute, AppEnv> {
  return makeTeamPlanMutationHandler(deps, (teamId, body: ChangeTeamPlanBody) =>
    deps.teamPlanBillingService.changePlan(teamId, body.plan),
  );
}

export const teamPlanIntervalChangeRoute = createRoute({
  method: "patch",
  path: "/api/teams/{teamId}/subscription/interval",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10, { failClosed: true })],
  request: {
    params: TeamIdParamsSchema,
    body: {
      content: { "application/json": { schema: ChangeTeamBillingIntervalBodySchema } },
      required: true,
    },
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: TeamPlanResponseSchema } },
      description:
        "Billing cycle switched on the current plan. During a trial either direction applies " +
        "immediately without billing and keeps the original trial end. After the trial monthly " +
        "to annual applies immediately and charges the annual price less credit for the unused " +
        "month; annual to monthly is scheduled for the end of the paid year.",
    },
    [httpStatus.PAYMENT_REQUIRED]: paymentDeclinedResponse,
    [httpStatus.FORBIDDEN]: ownerForbiddenResponse,
    [httpStatus.NOT_FOUND]: noSubscriptionResponse,
    [httpStatus.CONFLICT]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description:
        "Team already bills on that cycle, the subscription is not self-serve, or a change is " +
        "already scheduled (`PENDING_CHANGE_SCHEDULED`, clear it first)",
    },
    [httpStatus.BAD_GATEWAY]: providerUnavailableResponse,
  },
});

export function makeTeamPlanIntervalChangeHandler(
  deps: TeamPlanRouteDeps,
): RouteHandler<typeof teamPlanIntervalChangeRoute, AppEnv> {
  return makeTeamPlanMutationHandler(deps, (teamId, body: ChangeTeamBillingIntervalBody) =>
    deps.teamPlanBillingService.changeInterval(teamId, body.interval),
  );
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
        "Cancellation scheduled with Paddle for the next billing period; the team keeps its " +
        "plan until then.",
    },
    [httpStatus.FORBIDDEN]: ownerForbiddenResponse,
    [httpStatus.NOT_FOUND]: noSubscriptionResponse,
    [httpStatus.CONFLICT]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description:
        "Subscription is not self-serve, or a change is already scheduled " +
        "(`PENDING_CHANGE_SCHEDULED`, clear it first)",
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
      { success: true as const, data: await toOwnerPlanView(deps, teamId) },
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
      description:
        "Pending change cancelled: a scheduled cancellation is removed in Paddle, a pending " +
        "downgrade or switch to monthly billing is dropped locally. This is the only way to " +
        "unblock the other plan mutations while a change is scheduled.",
    },
    [httpStatus.FORBIDDEN]: ownerForbiddenResponse,
    [httpStatus.NOT_FOUND]: noSubscriptionResponse,
    [httpStatus.CONFLICT]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Subscription is not self-serve or has nothing pending",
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

    await deps.teamPlanBillingService.clearPendingChange(teamId);
    return c.json(
      { success: true as const, data: await toOwnerPlanView(deps, teamId) },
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
