import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import {
  ErrorResponseSchema,
  ProjectResponseSchema,
  toProjectDto,
  type ProjectDto,
} from "@huglead/shared/dtos";
import { UpdateProjectBodySchema, type UpdateProjectBody } from "@huglead/shared/validators";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requireProjectAdminOf } from "../middlewares/project.middleware.js";
import { projectService } from "../services/index.js";
import {
  adminOnlyResponse,
  invalidProjectResponse,
  ProjectIdParamsSchema,
  projectNotFoundResponse,
  teamRestrictedResponse,
} from "./project-route-common.js";

export const projectsUpdateRoute = createRoute({
  method: "patch",
  path: "/api/projects/{projectId}",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10)],
  request: {
    params: ProjectIdParamsSchema,
    body: {
      content: { "application/json": { schema: UpdateProjectBodySchema } },
      required: true,
    },
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: ProjectResponseSchema } },
      description: "Updated project",
    },
    [httpStatus.BAD_REQUEST]: invalidProjectResponse,
    [httpStatus.PAYMENT_REQUIRED]: teamRestrictedResponse,
    [httpStatus.FORBIDDEN]: adminOnlyResponse,
    [httpStatus.NOT_FOUND]: projectNotFoundResponse,
    [httpStatus.CONFLICT]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description:
        "Slug taken or reserved (`PROJECT_SLUG_TAKEN`), website used by another project of the " +
        "team (`PROJECT_WEBSITE_TAKEN`) or profile being built (`PROJECT_BUILDING`)",
    },
  },
});

export async function updateProject(
  userId: string,
  projectId: string,
  body: UpdateProjectBody,
): Promise<ProjectDto> {
  const { project, viewerRole } = await requireProjectAdminOf(projectId, userId);

  return toProjectDto(await projectService.update(project, body), viewerRole);
}

export const projectsUpdateHandler: RouteHandler<typeof projectsUpdateRoute, AppEnv> = async (
  c,
) => {
  const { projectId } = c.req.valid("param");
  const data = await updateProject(requireUser(c).id, projectId, c.req.valid("json"));

  return c.json({ success: true, data }, httpStatus.OK);
};
