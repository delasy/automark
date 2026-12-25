import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import { AcceptInviteResponseSchema, ErrorResponseSchema } from "@huglead/shared/dtos";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { organizationRosterService } from "../services/index.js";
import { InviteTokenParamsSchema } from "./organization-route-common.js";

export const invitesAcceptRoute = createRoute({
  method: "post",
  path: "/api/invites/{token}/accept",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10)],
  request: {
    params: InviteTokenParamsSchema,
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: AcceptInviteResponseSchema } },
      description: "Invite accepted; caller joined the organization",
    },
    [httpStatus.FORBIDDEN]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Logged-in email does not match the invite email",
    },
    [httpStatus.NOT_FOUND]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Invite not found",
    },
    [httpStatus.CONFLICT]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Invite already accepted",
    },
    [httpStatus.GONE]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Invite expired",
    },
  },
});

export const invitesAcceptHandler: RouteHandler<typeof invitesAcceptRoute, AppEnv> = async (c) => {
  const { token } = c.req.valid("param");
  const user = requireUser(c);
  const result = await organizationRosterService.accept(token, user.id, user.email);

  return c.json({ success: true, data: result }, httpStatus.OK);
};
