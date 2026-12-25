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
import { requireOrganizationOwnerOf } from "../middlewares/organization.middleware.js";
import { organizationService } from "../services/index.js";
import {
  OrganizationIdParamsSchema,
  organizationNotFoundResponse,
} from "./organization-route-common.js";

export const organizationsDeleteRoute = createRoute({
  method: "delete",
  path: "/api/organizations/{organizationId}",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10)],
  request: {
    params: OrganizationIdParamsSchema,
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: SuccessResponseSchema } },
      description: "Organization soft-deleted",
    },
    [httpStatus.FORBIDDEN]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Caller is not the organization owner",
    },
    [httpStatus.NOT_FOUND]: organizationNotFoundResponse,
    [httpStatus.CONFLICT]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "It is the caller's last organization",
    },
  },
});

export async function deleteOrganization(userId: string, organizationId: string): Promise<void> {
  await requireOrganizationOwnerOf(organizationId, userId);
  await organizationService.softDelete(organizationId, userId);
}

export const organizationsDeleteHandler: RouteHandler<
  typeof organizationsDeleteRoute,
  AppEnv
> = async (c) => {
  const user = requireUser(c);
  const { organizationId } = c.req.valid("param");

  await deleteOrganization(user.id, organizationId);

  return c.json(toSuccessResponseDto(), httpStatus.OK);
};
