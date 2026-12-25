import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import {
  ErrorResponseSchema,
  SuccessResponseSchema,
  toSuccessResponseDto,
} from "@huglead/shared/dtos";
import { ChangeMemberRoleBodySchema } from "@huglead/shared/validators";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requireOrganizationAdmin } from "../middlewares/organization.middleware.js";
import { organizationRosterService } from "../services/index.js";
import { OrganizationMemberParamsSchema } from "./organization-route-common.js";

export const organizationMembersUpdateRoute = createRoute({
  method: "patch",
  path: "/api/organizations/{organizationId}/members/{userId}",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10)],
  request: {
    params: OrganizationMemberParamsSchema,
    body: {
      content: { "application/json": { schema: ChangeMemberRoleBodySchema } },
      required: true,
    },
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: SuccessResponseSchema } },
      description: "Member role updated",
    },
    [httpStatus.BAD_REQUEST]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Invalid request",
    },
    [httpStatus.FORBIDDEN]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Caller is not an owner or admin, or target is the owner",
    },
    [httpStatus.NOT_FOUND]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Member not found for this organization",
    },
  },
});

export const organizationMembersUpdateHandler: RouteHandler<
  typeof organizationMembersUpdateRoute,
  AppEnv
> = async (c) => {
  const { organizationId, userId } = c.req.valid("param");
  const body = c.req.valid("json");

  await requireOrganizationAdmin(c, organizationId);
  await organizationRosterService.changeMemberRole(organizationId, userId, body.role);

  return c.json(toSuccessResponseDto(), httpStatus.OK);
};
