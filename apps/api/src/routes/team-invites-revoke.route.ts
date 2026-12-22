import { httpStatus, time } from "@automark/shared/constants";
import {
  ErrorResponseSchema,
  SuccessResponseSchema,
  toSuccessResponseDto,
} from "@automark/shared/dtos";
import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requireTeamAdmin } from "../middlewares/team.middleware.js";
import { teamRosterService } from "../services/index.js";
import { TeamInviteParamsSchema } from "./team-route-common.js";

export const teamInvitesRevokeRoute = createRoute({
  method: "delete",
  path: "/api/teams/{teamId}/invites/{inviteId}",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10)],
  request: {
    params: TeamInviteParamsSchema,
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
      description: "Invite not found for this team",
    },
  },
});

export const teamInvitesRevokeHandler: RouteHandler<typeof teamInvitesRevokeRoute, AppEnv> = async (
  c,
) => {
  const { teamId, inviteId } = c.req.valid("param");

  await requireTeamAdmin(c, teamId);
  await teamRosterService.revoke(teamId, inviteId);

  return c.json(toSuccessResponseDto(), httpStatus.OK);
};
