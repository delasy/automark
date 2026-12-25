import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import {
  ErrorResponseSchema,
  OrganizationInviteResponseSchema,
  toOrganizationInviteDto,
} from "@huglead/shared/dtos";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requireOrganizationAdmin } from "../middlewares/organization.middleware.js";
import { organizationRosterService } from "../services/index.js";
import { OrganizationInviteParamsSchema } from "./organization-route-common.js";

export const organizationInvitesResendRoute = createRoute({
  method: "post",
  path: "/api/organizations/{organizationId}/invites/{inviteId}/resend",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10)],
  request: {
    params: OrganizationInviteParamsSchema,
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: OrganizationInviteResponseSchema } },
      description: "Invite re-sent and expiry refreshed",
    },
    [httpStatus.FORBIDDEN]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Caller is not an owner or admin",
    },
    [httpStatus.NOT_FOUND]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Invite not found for this organization",
    },
    [httpStatus.TOO_MANY_REQUESTS]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Resent too soon (60s throttle)",
    },
    [httpStatus.BAD_GATEWAY]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description:
        "The invite email could not be sent (`INVITE_EMAIL_FAILED`); the invite keeps its " +
        "previous expiry and can be resent right away",
    },
  },
});

export const organizationInvitesResendHandler: RouteHandler<
  typeof organizationInvitesResendRoute,
  AppEnv
> = async (c) => {
  const { organizationId, inviteId } = c.req.valid("param");
  await requireOrganizationAdmin(c, organizationId);

  const invite = await organizationRosterService.resend(organizationId, inviteId);
  return c.json({ success: true, data: toOrganizationInviteDto(invite) }, httpStatus.OK);
};
