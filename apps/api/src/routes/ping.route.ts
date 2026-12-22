import { httpStatus, time } from "@automark/shared/constants";
import type { RouteHandler } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import type { AppEnv } from "../lib/factory.js";
import { ipLimiter } from "../middlewares/limiter.middleware.js";

export const pingRoute = createRoute({
  method: "get",
  path: "/api/ping",
  middleware: [ipLimiter(time.ONE_SECOND, 5)],
  responses: {
    [httpStatus.NO_CONTENT]: {
      description: "The api is reachable",
    },
  },
});

export const pingHandler: RouteHandler<typeof pingRoute, AppEnv> = (c) => {
  c.header("Cache-Control", "no-store");
  return c.body(null, httpStatus.NO_CONTENT);
};
