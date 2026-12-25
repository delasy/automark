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
import { requireOrganizationMembershipForShellOf } from "../middlewares/organization.middleware.js";
import { organizationRosterService } from "../services/index.js";
import {
  OrganizationIdParamsSchema,
  organizationNotFoundResponse,
} from "./organization-route-common.js";

export const organizationsLeaveRoute = createRoute({
  method: "post",
  path: "/api/organizations/{organizationId}/leave",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10)],
  request: {
    params: OrganizationIdParamsSchema,
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: SuccessResponseSchema } },
      description: "Caller left the organization",
    },
    [httpStatus.FORBIDDEN]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "The owner cannot leave the organization",
    },
    [httpStatus.NOT_FOUND]: organizationNotFoundResponse,
  },
});

export async function leaveOrganization(userId: string, organizationId: string): Promise<void> {
  await requireOrganizationMembershipForShellOf(organizationId, userId);
  await organizationRosterService.leave(organizationId, userId);
}

export const organizationsLeaveHandler: RouteHandler<
  typeof organizationsLeaveRoute,
  AppEnv
> = async (c) => {
  const { organizationId } = c.req.valid("param");
  const user = requireUser(c);

  await leaveOrganization(user.id, organizationId);

  return c.json(toSuccessResponseDto(), httpStatus.OK);
};
