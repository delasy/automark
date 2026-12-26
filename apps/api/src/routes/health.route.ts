import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import { HealthResponseSchema, toHealthResponseDto } from "@huglead/shared/dtos";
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
  const { database } = await healthService.checkReadiness();
  return c.json(toHealthResponseDto({ database }), httpStatus.OK);
};
