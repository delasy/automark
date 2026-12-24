import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import { ProjectResponseSchema, toProjectDto } from "@huglead/shared/dtos";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requireProjectMembershipOf } from "../middlewares/project.middleware.js";
import {
  invalidRequestResponse,
  ProjectIdParamsSchema,
  projectNotFoundResponse,
  teamRestrictedResponse,
} from "./project-route-common.js";

export const projectsGetRoute = createRoute({
  method: "get",
  path: "/api/projects/{projectId}",
  middleware: [userLimiter(time.ONE_SECOND * 5, 30)],
  request: {
    params: ProjectIdParamsSchema,
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: ProjectResponseSchema } },
      description: "The project",
    },
    [httpStatus.BAD_REQUEST]: invalidRequestResponse,
    [httpStatus.PAYMENT_REQUIRED]: teamRestrictedResponse,
    [httpStatus.NOT_FOUND]: projectNotFoundResponse,
  },
});

export const projectsGetHandler: RouteHandler<typeof projectsGetRoute, AppEnv> = async (c) => {
  const { projectId } = c.req.valid("param");
  const { project, viewerRole } = await requireProjectMembershipOf(projectId, requireUser(c).id);

  return c.json({ success: true, data: toProjectDto(project, viewerRole) }, httpStatus.OK);
};
