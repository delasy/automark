import { httpStatus } from "@automark/shared/constants";
import { ErrorResponseSchema, LoginMethodResponseSchema } from "@automark/shared/dtos";
import { LoginMethodBodySchema } from "@automark/shared/validators";
import { authLimiter } from "../middlewares/limiter.middleware.js";
import type { AccountService } from "../services/account.service.js";
import type { AppEnv, RouteHandler } from "./route-common.js";
import { createRoute } from "./route-common.js";

export interface LoginMethodRouteDeps {
  accountService: Pick<AccountService, "resolveLoginMethod">;
}

export const loginMethodRoute = createRoute({
  method: "post",
  path: "/api/login-method",
  middleware: [authLimiter()],
  request: {
    body: {
      content: { "application/json": { schema: LoginMethodBodySchema } },
      required: true,
    },
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: LoginMethodResponseSchema } },
      description:
        "How the user should authenticate, that a magic link was sent, or that no account exists",
    },
    [httpStatus.BAD_REQUEST]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Invalid email, or a return path that leaves the site",
    },
  },
});

export function makeLoginMethodHandler(
  deps: LoginMethodRouteDeps,
): RouteHandler<typeof loginMethodRoute, AppEnv> {
  return async (c) => {
    const { email, returnPath } = c.req.valid("json");
    const method = await deps.accountService.resolveLoginMethod(
      email,
      c.req.raw.headers,
      returnPath,
    );

    return c.json({ success: true as const, data: { method } }, httpStatus.OK);
  };
}
