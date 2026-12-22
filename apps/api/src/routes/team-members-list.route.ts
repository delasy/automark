import { httpStatus, time } from "@automark/shared/constants";
import {
  TeamRosterResponseSchema,
  toTeamRosterActiveDto,
  toTeamRosterInvitedDto,
} from "@automark/shared/dtos";
import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requireTeamMembership } from "../middlewares/team.middleware.js";
import { teamRosterService } from "../services/index.js";
import { TeamIdParamsSchema, teamNotFoundResponse } from "./team-route-common.js";

export const teamMembersListRoute = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/members",
  middleware: [userLimiter(time.ONE_SECOND * 5, 30)],
  request: {
    params: TeamIdParamsSchema,
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: TeamRosterResponseSchema } },
      description: "Active members and pending invites for the team",
    },
    [httpStatus.NOT_FOUND]: teamNotFoundResponse,
  },
});

export const teamMembersListHandler: RouteHandler<typeof teamMembersListRoute, AppEnv> = async (
  c,
) => {
  const { teamId } = c.req.valid("param");
  await requireTeamMembership(c, teamId);

  const { members, invites } = await teamRosterService.getRoster(teamId);
  const now = new Date();

  return c.json(
    {
      success: true,
      data: {
        members: members.map(toTeamRosterActiveDto),
        invites: invites.map((invite) => toTeamRosterInvitedDto(invite, now)),
      },
    },
    httpStatus.OK,
  );
};
