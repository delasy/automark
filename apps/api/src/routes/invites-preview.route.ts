import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import {
  ErrorResponseSchema,
  OrganizationInvitePreviewResponseSchema,
  toOrganizationInvitePreviewDto,
} from "@huglead/shared/dtos";
import type { AppEnv } from "../lib/factory.js";
import { ipLimiter } from "../middlewares/limiter.middleware.js";
import { organizationRosterService } from "../services/index.js";
import { InviteTokenParamsSchema } from "./organization-route-common.js";

export const invitesPreviewRoute = createRoute({
  method: "get",
  path: "/api/invites/{token}",
  middleware: [ipLimiter(time.ONE_MINUTE, 60)],
  request: {
    params: InviteTokenParamsSchema,
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: OrganizationInvitePreviewResponseSchema } },
      description: "Public invite preview for the accept screen",
    },
    [httpStatus.NOT_FOUND]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Invite not found",
    },
  },
});

export const invitesPreviewHandler: RouteHandler<typeof invitesPreviewRoute, AppEnv> = async (
  c,
) => {
  const { token } = c.req.valid("param");
  const invite = await organizationRosterService.preview(token);

  return c.json({ success: true, data: toOrganizationInvitePreviewDto(invite) }, httpStatus.OK);
};
