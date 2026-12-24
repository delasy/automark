import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import {
  ErrorResponseSchema,
  ProjectResponseSchema,
  toProjectDto,
  type ProjectDto,
} from "@huglead/shared/dtos";
import { CreateProjectBodySchema, type CreateProjectBody } from "@huglead/shared/validators";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requireTeamAdminOf } from "../middlewares/team.middleware.js";
import { projectService } from "../services/index.js";
import {
  adminOnlyResponse,
  invalidProjectResponse,
  teamRestrictedResponse,
} from "./project-route-common.js";
import { teamNotFoundResponse } from "./team-route-common.js";

export const projectsCreateRoute = createRoute({
  method: "post",
  path: "/api/projects",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10)],
  request: {
    body: {
      content: { "application/json": { schema: CreateProjectBodySchema } },
      required: true,
    },
  },
  responses: {
    [httpStatus.CREATED]: {
      content: { "application/json": { schema: ProjectResponseSchema } },
      description: "Newly created project",
    },
    [httpStatus.BAD_REQUEST]: invalidProjectResponse,
    [httpStatus.PAYMENT_REQUIRED]: teamRestrictedResponse,
    [httpStatus.FORBIDDEN]: adminOnlyResponse,
    [httpStatus.NOT_FOUND]: teamNotFoundResponse,
    [httpStatus.CONFLICT]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description:
        "Slug taken or reserved (`PROJECT_SLUG_TAKEN`), website used by another project of the " +
        "team (`PROJECT_WEBSITE_TAKEN`) or no project left in the team (`PROJECT_LIMIT_REACHED`)",
    },
  },
});

export async function createProject(userId: string, body: CreateProjectBody): Promise<ProjectDto> {
  const { viewerRole } = await requireTeamAdminOf(body.teamId, userId);

  return toProjectDto(await projectService.create(body), viewerRole);
}

export const projectsCreateHandler: RouteHandler<typeof projectsCreateRoute, AppEnv> = async (
  c,
) => {
  const data = await createProject(requireUser(c).id, c.req.valid("json"));

  return c.json({ success: true, data }, httpStatus.CREATED);
};
