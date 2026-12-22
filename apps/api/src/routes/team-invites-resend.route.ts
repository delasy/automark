import { httpStatus, time } from "@automark/shared/constants";
import {
  ErrorResponseSchema,
  TeamInviteResponseSchema,
  toTeamInviteDto,
} from "@automark/shared/dtos";
import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requireTeamAdmin } from "../middlewares/team.middleware.js";
import { teamRosterService } from "../services/index.js";
import { TeamInviteParamsSchema } from "./team-route-common.js";

export const teamInvitesResendRoute = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/invites/{inviteId}/resend",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10)],
  request: {
    params: TeamInviteParamsSchema,
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: TeamInviteResponseSchema } },
      description: "Invite re-sent and expiry refreshed",
    },
    [httpStatus.FORBIDDEN]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Caller is not an owner or admin",
    },
    [httpStatus.NOT_FOUND]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Invite not found for this team",
    },
    [httpStatus.TOO_MANY_REQUESTS]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Resent too soon (60s throttle)",
    },
    [httpStatus.BAD_GATEWAY]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description:
        "The invite email could not be sent (`INVITE_EMAIL_FAILED`); the invite keeps its " +
        "previous expiry and can be resent right away",
    },
  },
});

export const teamInvitesResendHandler: RouteHandler<typeof teamInvitesResendRoute, AppEnv> = async (
  c,
) => {
  const { teamId, inviteId } = c.req.valid("param");
  await requireTeamAdmin(c, teamId);

  const invite = await teamRosterService.resend(teamId, inviteId);
  return c.json({ success: true, data: toTeamInviteDto(invite) }, httpStatus.OK);
};
