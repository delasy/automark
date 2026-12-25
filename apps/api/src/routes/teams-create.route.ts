import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { e2e, httpStatus, time } from "@huglead/shared/constants";
import {
  ErrorResponseSchema,
  TeamResponseSchema,
  toTeamDto,
  type TeamDto,
} from "@huglead/shared/dtos";
import { CreateTeamBodySchema, type CreateTeamBody } from "@huglead/shared/validators";
import { env } from "../env.js";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { teamService } from "../services/index.js";
import { teamLogoUrl } from "./team-route-common.js";

export const teamsCreateRoute = createRoute({
  method: "post",
  path: "/api/teams",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10)],
  request: {
    body: {
      content: { "application/json": { schema: CreateTeamBodySchema } },
      required: true,
    },
  },
  responses: {
    [httpStatus.CREATED]: {
      content: { "application/json": { schema: TeamResponseSchema } },
      description: "Newly created team",
    },
    [httpStatus.BAD_REQUEST]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Invalid request",
    },
    [httpStatus.CONFLICT]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Slug taken or reserved",
    },
  },
});

export async function createTeam(
  userId: string,
  body: CreateTeamBody,
  fixtureAccess: string | undefined,
): Promise<TeamDto> {
  const fixtureSubscription = fixtureAccess === e2e.TEAM_FIXTURE_ACCESS_VALUE;
  const team = await teamService.create(userId, body.name, body.slug, { fixtureSubscription });

  return toTeamDto(
    team,
    "owner",
    fixtureSubscription ? "normal" : "restricted",
    !fixtureSubscription,
    teamLogoUrl(team),
  );
}

export const teamsCreateHandler: RouteHandler<typeof teamsCreateRoute, AppEnv> = async (c) => {
  const user = requireUser(c);
  const fixtureAccess = env.E2E ? c.req.header(e2e.TEAM_FIXTURE_ACCESS_HEADER) : undefined;
  const data = await createTeam(user.id, c.req.valid("json"), fixtureAccess);

  return c.json({ success: true, data }, httpStatus.CREATED);
};
