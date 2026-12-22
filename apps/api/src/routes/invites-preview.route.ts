import { httpStatus, time } from "@automark/shared/constants";
import {
  ErrorResponseSchema,
  TeamInvitePreviewResponseSchema,
  toTeamInvitePreviewDto,
} from "@automark/shared/dtos";
import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import type { AppEnv } from "../lib/factory.js";
import { ipLimiter } from "../middlewares/limiter.middleware.js";
import { teamRosterService } from "../services/index.js";
import { InviteTokenParamsSchema } from "./team-route-common.js";

export const invitesPreviewRoute = createRoute({
  method: "get",
  path: "/api/invites/{token}",
  middleware: [ipLimiter(time.ONE_MINUTE, 60)],
  request: {
    params: InviteTokenParamsSchema,
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: TeamInvitePreviewResponseSchema } },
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
  const invite = await teamRosterService.preview(token);

  return c.json({ success: true, data: toTeamInvitePreviewDto(invite) }, httpStatus.OK);
};
