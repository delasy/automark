import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import { SuccessResponseSchema, toSuccessResponseDto } from "@huglead/shared/dtos";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requireOrganizationMembershipForShell } from "../middlewares/organization.middleware.js";
import { organizationService } from "../services/index.js";
import {
  OrganizationIdParamsSchema,
  organizationNotFoundResponse,
} from "./organization-route-common.js";

export const organizationsMarkSeenRoute = createRoute({
  method: "post",
  path: "/api/organizations/{organizationId}/seen",
  middleware: [userLimiter(time.ONE_SECOND * 5, 60)],
  request: {
    params: OrganizationIdParamsSchema,
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: SuccessResponseSchema } },
      description: "Last-seen organization recorded",
    },
    [httpStatus.NOT_FOUND]: organizationNotFoundResponse,
  },
});

export const organizationsMarkSeenHandler: RouteHandler<
  typeof organizationsMarkSeenRoute,
  AppEnv
> = async (c) => {
  const user = requireUser(c);
  const { organizationId } = c.req.valid("param");
  const { organization } = await requireOrganizationMembershipForShell(c, organizationId);

  await organizationService.recordLastSeen(user.id, organization.id);
  return c.json(toSuccessResponseDto(), httpStatus.OK);
};
