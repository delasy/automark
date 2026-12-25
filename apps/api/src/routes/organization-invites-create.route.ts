import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import {
  ErrorResponseSchema,
  OrganizationInviteResponseSchema,
  toOrganizationInviteDto,
} from "@huglead/shared/dtos";
import { InviteMemberBodySchema } from "@huglead/shared/validators";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requireOrganizationAdmin } from "../middlewares/organization.middleware.js";
import { organizationRosterService } from "../services/index.js";
import {
  OrganizationIdParamsSchema,
  organizationNotFoundResponse,
} from "./organization-route-common.js";

export const organizationInvitesCreateRoute = createRoute({
  method: "post",
  path: "/api/organizations/{organizationId}/invites",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10)],
  request: {
    params: OrganizationIdParamsSchema,
    body: {
      content: { "application/json": { schema: InviteMemberBodySchema } },
      required: true,
    },
  },
  responses: {
    [httpStatus.CREATED]: {
      content: { "application/json": { schema: OrganizationInviteResponseSchema } },
      description: "Invite created or refreshed and email sent",
    },
    [httpStatus.BAD_REQUEST]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Invalid request",
    },
    [httpStatus.PAYMENT_REQUIRED]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description:
        "Organization access is restricted (no active subscription); subscribe from Billing",
    },
    [httpStatus.FORBIDDEN]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Caller is not an owner or admin",
    },
    [httpStatus.NOT_FOUND]: organizationNotFoundResponse,
    [httpStatus.CONFLICT]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Email already belongs to an active member",
    },
    [httpStatus.BAD_GATEWAY]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description:
        "The invite email could not be sent (`INVITE_EMAIL_FAILED`); a new invite is dropped " +
        "and a refreshed one keeps its previous role and expiry",
    },
  },
});

export const organizationInvitesCreateHandler: RouteHandler<
  typeof organizationInvitesCreateRoute,
  AppEnv
> = async (c) => {
  const { organizationId } = c.req.valid("param");
  const body = c.req.valid("json");
  const user = requireUser(c);

  await requireOrganizationAdmin(c, organizationId);

  const invite = await organizationRosterService.invite(
    organizationId,
    user.id,
    body.email,
    body.role,
  );
  return c.json({ success: true, data: toOrganizationInviteDto(invite) }, httpStatus.CREATED);
};
