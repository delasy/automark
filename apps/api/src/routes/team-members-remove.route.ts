import { httpStatus, time } from "@automark/shared/constants";
import {
  ErrorResponseSchema,
  SuccessResponseSchema,
  toSuccessResponseDto,
} from "@automark/shared/dtos";
import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requireTeamAdmin } from "../middlewares/team.middleware.js";
import { teamRosterService } from "../services/index.js";
import { TeamMemberParamsSchema } from "./team-route-common.js";

export const teamMembersRemoveRoute = createRoute({
  method: "delete",
  path: "/api/teams/{teamId}/members/{userId}",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10)],
  request: {
    params: TeamMemberParamsSchema,
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: SuccessResponseSchema } },
      description: "Member removed",
    },
    [httpStatus.FORBIDDEN]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Caller is not an owner or admin, target is the owner, or self-removal",
    },
    [httpStatus.NOT_FOUND]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Member not found for this team",
    },
  },
});

export const teamMembersRemoveHandler: RouteHandler<typeof teamMembersRemoveRoute, AppEnv> = async (
  c,
) => {
  const { teamId, userId } = c.req.valid("param");
  const caller = requireUser(c);

  await requireTeamAdmin(c, teamId);
  await teamRosterService.removeMember(teamId, userId, caller.id);

  return c.json(toSuccessResponseDto(), httpStatus.OK);
};
