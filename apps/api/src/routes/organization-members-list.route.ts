import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import {
  OrganizationRosterResponseSchema,
  toOrganizationRosterActiveDto,
  toOrganizationRosterInvitedDto,
} from "@huglead/shared/dtos";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requireOrganizationMembership } from "../middlewares/organization.middleware.js";
import { organizationRosterService } from "../services/index.js";
import {
  OrganizationIdParamsSchema,
  organizationNotFoundResponse,
} from "./organization-route-common.js";

export const organizationMembersListRoute = createRoute({
  method: "get",
  path: "/api/organizations/{organizationId}/members",
  middleware: [userLimiter(time.ONE_SECOND * 5, 30)],
  request: {
    params: OrganizationIdParamsSchema,
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: OrganizationRosterResponseSchema } },
      description: "Active members and pending invites for the organization",
    },
    [httpStatus.NOT_FOUND]: organizationNotFoundResponse,
  },
});

export const organizationMembersListHandler: RouteHandler<
  typeof organizationMembersListRoute,
  AppEnv
> = async (c) => {
  const { organizationId } = c.req.valid("param");
  await requireOrganizationMembership(c, organizationId);

  const { members, invites } = await organizationRosterService.getRoster(organizationId);
  const now = new Date();

  return c.json(
    {
      success: true,
      data: {
        members: members.map(toOrganizationRosterActiveDto),
        invites: invites.map((invite) => toOrganizationRosterInvitedDto(invite, now)),
      },
    },
    httpStatus.OK,
  );
};
