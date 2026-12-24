import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import { SuccessResponseSchema, toSuccessResponseDto } from "@huglead/shared/dtos";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requireProjectOwnerOf } from "../middlewares/project.middleware.js";
import { projectService } from "../services/index.js";
import {
  invalidRequestResponse,
  ownerOnlyResponse,
  ProjectIdParamsSchema,
  projectNotFoundResponse,
  teamRestrictedResponse,
} from "./project-route-common.js";

export const projectsDeleteRoute = createRoute({
  method: "delete",
  path: "/api/projects/{projectId}",
  middleware: [userLimiter(time.ONE_SECOND * 10, 10)],
  request: {
    params: ProjectIdParamsSchema,
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: SuccessResponseSchema } },
      description: "Project deleted with its searches, leads and message templates",
    },
    [httpStatus.BAD_REQUEST]: invalidRequestResponse,
    [httpStatus.PAYMENT_REQUIRED]: teamRestrictedResponse,
    [httpStatus.FORBIDDEN]: ownerOnlyResponse,
    [httpStatus.NOT_FOUND]: projectNotFoundResponse,
  },
});

export async function deleteProject(userId: string, projectId: string): Promise<void> {
  const { project } = await requireProjectOwnerOf(projectId, userId);
  await projectService.delete(project.id);
}

export const projectsDeleteHandler: RouteHandler<typeof projectsDeleteRoute, AppEnv> = async (
  c,
) => {
  const { projectId } = c.req.valid("param");
  await deleteProject(requireUser(c).id, projectId);

  return c.json(toSuccessResponseDto(), httpStatus.OK);
};
