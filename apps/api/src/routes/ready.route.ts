import { errors, httpStatus, time } from "@automark/shared/constants";
import {
  ErrorResponseSchema,
  SuccessResponseSchema,
  toErrorResponseDto,
  toSuccessResponseDto,
} from "@automark/shared/dtos";
import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import type { AppEnv } from "../lib/factory.js";
import { ipLimiter } from "../middlewares/limiter.middleware.js";
import { HealthService } from "../services/health.service.js";

const healthService = new HealthService();

export const readyRoute = createRoute({
  method: "get",
  path: "/api/ready",
  middleware: [ipLimiter(time.ONE_SECOND, 5)],
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: SuccessResponseSchema } },
      description: "All dependencies reachable",
    },
    [httpStatus.SERVICE_UNAVAILABLE]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "A required dependency is unreachable; the instance should be deregistered",
    },
  },
});

export const readyHandler: RouteHandler<typeof readyRoute, AppEnv> = async (c) => {
  const { database } = await healthService.checkReadiness();

  if (!database) {
    return c.json(toErrorResponseDto(errors.SERVICE_UNAVAILABLE), httpStatus.SERVICE_UNAVAILABLE);
  }

  return c.json(toSuccessResponseDto(), httpStatus.OK);
};
