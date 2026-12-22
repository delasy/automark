import { httpStatus, time } from "@automark/shared/constants";
import {
  BillingAddressResponseSchema,
  BillingResponseSchema,
  ErrorResponseSchema,
  toBillingAddressDto,
  toBillingDto,
} from "@automark/shared/dtos";
import { UpdateBillingAddressBodySchema } from "@automark/shared/validators";
import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import type { AppEnv } from "../lib/factory.js";
import { addRequestLineFields } from "../lib/request-timing.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requireTeamAdmin } from "../middlewares/team.middleware.js";
import type { TeamBillingService } from "../services/team-billing.service.js";
import { TeamIdParamsSchema, teamNotFoundResponse } from "./team-route-common.js";

export interface TeamBillingRouteDeps {
  teamBillingService: TeamBillingService;
}

const forbiddenResponse = {
  content: { "application/json": { schema: ErrorResponseSchema } },
  description: "Caller is not a team owner or admin",
} as const;

export const teamBillingGetRoute = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/billing",
  middleware: [userLimiter(time.ONE_MINUTE, 60, { failClosed: true })],
  request: { params: TeamIdParamsSchema },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: BillingResponseSchema } },
      description: "Team billing: address",
    },
    [httpStatus.FORBIDDEN]: forbiddenResponse,
    [httpStatus.NOT_FOUND]: teamNotFoundResponse,
  },
});

export function makeTeamBillingGetHandler(
  deps: TeamBillingRouteDeps,
): RouteHandler<typeof teamBillingGetRoute, AppEnv> {
  return async (c) => {
    const { teamId } = c.req.valid("param");
    addRequestLineFields({ teamId });
    await requireTeamAdmin(c, teamId);

    const billing = await deps.teamBillingService.getBilling(teamId);
    return c.json({ success: true as const, data: toBillingDto(billing) }, httpStatus.OK);
  };
}

export const teamBillingAddressUpdateRoute = createRoute({
  method: "put",
  path: "/api/teams/{teamId}/billing/address",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10, { failClosed: true })],
  request: {
    params: TeamIdParamsSchema,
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
    [httpStatus.NOT_FOUND]: teamNotFoundResponse,
    [httpStatus.BAD_GATEWAY]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Payment provider unavailable",
    },
  },
});

export function makeTeamBillingAddressUpdateHandler(
  deps: TeamBillingRouteDeps,
): RouteHandler<typeof teamBillingAddressUpdateRoute, AppEnv> {
  return async (c) => {
    const { teamId } = c.req.valid("param");
    const body = c.req.valid("json");

    addRequestLineFields({ teamId });
    await requireTeamAdmin(c, teamId);

    const address = await deps.teamBillingService.upsertAddress(teamId, body);
    return c.json({ success: true as const, data: toBillingAddressDto(address) }, httpStatus.OK);
  };
}
