import { httpStatus, time } from "@automark/shared/constants";
import {
  ErrorResponseSchema,
  PlanLimitReachedResponseSchema,
  TeamInviteResponseSchema,
  toTeamInviteDto,
} from "@automark/shared/dtos";
import { InviteMemberBodySchema } from "@automark/shared/validators";
import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requireTeamAdmin } from "../middlewares/team.middleware.js";
import { teamRosterService } from "../services/index.js";
import { TeamIdParamsSchema, teamNotFoundResponse } from "./team-route-common.js";

export const teamInvitesCreateRoute = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/invites",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10)],
  request: {
    params: TeamIdParamsSchema,
    body: {
      content: { "application/json": { schema: InviteMemberBodySchema } },
      required: true,
    },
  },
  responses: {
    [httpStatus.CREATED]: {
      content: { "application/json": { schema: TeamInviteResponseSchema } },
      description: "Invite created or refreshed and email sent",
    },
    [httpStatus.BAD_REQUEST]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Invalid request",
    },
    [httpStatus.PAYMENT_REQUIRED]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Team access is restricted (no active plan); reactivate from Billing",
    },
    [httpStatus.FORBIDDEN]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Caller is not an owner or admin",
    },
    [httpStatus.NOT_FOUND]: teamNotFoundResponse,
    [httpStatus.CONFLICT]: {
      content: {
        "application/json": { schema: PlanLimitReachedResponseSchema.or(ErrorResponseSchema) },
      },
      description:
        "Email already belongs to an active member, or active members and the team's other " +
        "open invites already fill its plan's member cap (`PLAN_LIMIT_REACHED`, naming the " +
        "team's plan)",
    },
    [httpStatus.BAD_GATEWAY]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description:
        "The invite email could not be sent (`INVITE_EMAIL_FAILED`); a new invite is dropped " +
        "and a refreshed one keeps its previous role and expiry",
    },
  },
});

export const teamInvitesCreateHandler: RouteHandler<typeof teamInvitesCreateRoute, AppEnv> = async (
  c,
) => {
  const { teamId } = c.req.valid("param");
  const body = c.req.valid("json");
  const user = requireUser(c);

  await requireTeamAdmin(c, teamId);

  const invite = await teamRosterService.invite(teamId, user.id, body.email, body.role);
  return c.json({ success: true, data: toTeamInviteDto(invite) }, httpStatus.CREATED);
};
