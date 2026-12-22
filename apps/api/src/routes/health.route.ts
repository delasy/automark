import { httpStatus, time } from "@automark/shared/constants";
import { HealthResponseSchema, toHealthResponseDto } from "@automark/shared/dtos";
import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import type { AppEnv } from "../lib/factory.js";
import { ipLimiter } from "../middlewares/limiter.middleware.js";
import { HealthService } from "../services/health.service.js";

const healthService = new HealthService();

export const healthRoute = createRoute({
  method: "get",
  path: "/api/health",
  middleware: [ipLimiter(time.ONE_SECOND, 5)],
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: HealthResponseSchema } },
      description: "Liveness + database reachability",
    },
  },
});

export const healthHandler: RouteHandler<typeof healthRoute, AppEnv> = async (c) => {
  const { database } = await healthService.check();
  return c.json(toHealthResponseDto({ database }), httpStatus.OK);
};
