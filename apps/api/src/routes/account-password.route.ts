import { httpStatus, time } from "@automark/shared/constants";
import { ErrorResponseSchema, SuccessResponseSchema } from "@automark/shared/dtos";
import { SetPasswordBodySchema } from "@automark/shared/validators";
import type { AccountService } from "../services/account.service.js";
import type { AppEnv, RouteHandler } from "./route-common.js";
import { createRoute, requireUser, userLimiter } from "./route-common.js";

export interface AccountPasswordRouteDeps {
  accountService: Pick<AccountService, "setPassword">;
}

export const accountPasswordSetRoute = createRoute({
  method: "post",
  path: "/api/account/password/set",
  middleware: [userLimiter(time.ONE_MINUTE, 10)],
  request: {
    body: {
      content: { "application/json": { schema: SetPasswordBodySchema } },
      required: true,
    },
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: SuccessResponseSchema } },
      description: "Password set",
    },
    [httpStatus.BAD_REQUEST]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Invalid body",
    },
    [httpStatus.UNAUTHORIZED]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Not authenticated",
    },
    [httpStatus.CONFLICT]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "A password is already set; use change password instead",
    },
  },
});

export function makeAccountPasswordSetHandler(
  deps: AccountPasswordRouteDeps,
): RouteHandler<typeof accountPasswordSetRoute, AppEnv> {
  return async (c) => {
    const user = requireUser(c);
    const { newPassword } = c.req.valid("json");

    await deps.accountService.setPassword(user.id, newPassword, c.req.raw.headers);
    return c.json({ success: true as const }, httpStatus.OK);
  };
}
