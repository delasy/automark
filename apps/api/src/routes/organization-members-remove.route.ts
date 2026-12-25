import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import {
  ErrorResponseSchema,
  SuccessResponseSchema,
  toSuccessResponseDto,
} from "@huglead/shared/dtos";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requireOrganizationAdmin } from "../middlewares/organization.middleware.js";
import { organizationRosterService } from "../services/index.js";
import { OrganizationMemberParamsSchema } from "./organization-route-common.js";

export const organizationMembersRemoveRoute = createRoute({
  method: "delete",
  path: "/api/organizations/{organizationId}/members/{userId}",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10)],
  request: {
    params: OrganizationMemberParamsSchema,
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: SuccessResponseSchema } },
      description: "Member removed",
    },
    [httpStatus.FORBIDDEN]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Caller is not an owner or admin, target is the owner, or self-removal",
    },
    [httpStatus.NOT_FOUND]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Member not found for this organization",
    },
  },
});

export const organizationMembersRemoveHandler: RouteHandler<
  typeof organizationMembersRemoveRoute,
  AppEnv
> = async (c) => {
  const { organizationId, userId } = c.req.valid("param");
  const caller = requireUser(c);

  await requireOrganizationAdmin(c, organizationId);
  await organizationRosterService.removeMember(organizationId, userId, caller.id);

  return c.json(toSuccessResponseDto(), httpStatus.OK);
};
