import { httpStatus, time } from "@automark/shared/constants";
import {
  ErrorResponseSchema,
  SuccessResponseSchema,
  toSuccessResponseDto,
} from "@automark/shared/dtos";
import { ChangeMemberRoleBodySchema } from "@automark/shared/validators";
import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requireTeamAdmin } from "../middlewares/team.middleware.js";
import { teamRosterService } from "../services/index.js";
import { TeamMemberParamsSchema } from "./team-route-common.js";

export const teamMembersUpdateRoute = createRoute({
  method: "patch",
  path: "/api/teams/{teamId}/members/{userId}",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10)],
  request: {
    params: TeamMemberParamsSchema,
    body: {
      content: { "application/json": { schema: ChangeMemberRoleBodySchema } },
      required: true,
    },
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: SuccessResponseSchema } },
      description: "Member role updated",
    },
    [httpStatus.BAD_REQUEST]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Invalid request",
    },
    [httpStatus.FORBIDDEN]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Caller is not an owner or admin, or target is the owner",
    },
    [httpStatus.NOT_FOUND]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Member not found for this team",
    },
  },
});

export const teamMembersUpdateHandler: RouteHandler<typeof teamMembersUpdateRoute, AppEnv> = async (
  c,
) => {
  const { teamId, userId } = c.req.valid("param");
  const body = c.req.valid("json");

  await requireTeamAdmin(c, teamId);
  await teamRosterService.changeMemberRole(teamId, userId, body.role);

  return c.json(toSuccessResponseDto(), httpStatus.OK);
};
