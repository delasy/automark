import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import { SlugAvailableResponseSchema } from "@huglead/shared/dtos";
import {
  ProjectSlugAvailableQuerySchema,
  type ProjectSlugAvailableQuery,
} from "@huglead/shared/validators";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import type { SlugAvailability } from "../lib/slug-availability.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { canOpenProject } from "../middlewares/project.middleware.js";
import { projectService } from "../services/index.js";
import { invalidRequestResponse } from "./project-route-common.js";

export const projectsSlugAvailableRoute = createRoute({
  method: "get",
  path: "/api/projects/slug-available",
  middleware: [userLimiter(time.ONE_SECOND * 5, 60)],
  request: {
    query: ProjectSlugAvailableQuerySchema,
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: SlugAvailableResponseSchema } },
      description: "Whether the slug is available, with a reason when not",
    },
    [httpStatus.BAD_REQUEST]: invalidRequestResponse,
  },
});

export async function checkProjectSlug(
  userId: string,
  { excludeProjectId, slug }: ProjectSlugAvailableQuery,
): Promise<SlugAvailability> {
  const isExcluded =
    excludeProjectId !== undefined && (await canOpenProject(excludeProjectId, userId));

  return projectService.checkSlugAvailability(slug, isExcluded ? excludeProjectId : undefined);
}

export const projectsSlugAvailableHandler: RouteHandler<
  typeof projectsSlugAvailableRoute,
  AppEnv
> = async (c) => {
  const data = await checkProjectSlug(requireUser(c).id, c.req.valid("query"));

  return c.json({ success: true, data }, httpStatus.OK);
};
