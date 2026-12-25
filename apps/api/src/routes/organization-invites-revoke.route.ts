import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import {
  ErrorResponseSchema,
  SuccessResponseSchema,
  toSuccessResponseDto,
} from "@huglead/shared/dtos";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requireOrganizationAdmin } from "../middlewares/organization.middleware.js";
import { organizationRosterService } from "../services/index.js";
import { OrganizationInviteParamsSchema } from "./organization-route-common.js";

export const organizationInvitesRevokeRoute = createRoute({
  method: "delete",
  path: "/api/organizations/{organizationId}/invites/{inviteId}",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10)],
  request: {
    params: OrganizationInviteParamsSchema,
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: SuccessResponseSchema } },
      description: "Invite revoked",
    },
    [httpStatus.FORBIDDEN]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Caller is not an owner or admin",
    },
    [httpStatus.NOT_FOUND]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Invite not found for this organization",
    },
  },
});

export const organizationInvitesRevokeHandler: RouteHandler<
  typeof organizationInvitesRevokeRoute,
  AppEnv
> = async (c) => {
  const { organizationId, inviteId } = c.req.valid("param");

  await requireOrganizationAdmin(c, organizationId);
  await organizationRosterService.revoke(organizationId, inviteId);

  return c.json(toSuccessResponseDto(), httpStatus.OK);
};
