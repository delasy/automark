import { httpStatus, time } from "@automark/shared/constants";
import { ErrorResponseSchema, SuccessResponseSchema } from "@automark/shared/dtos";
import type { AccountService } from "../services/account.service.js";
import type { AppEnv, RouteHandler } from "./route-common.js";
import { createRoute, requireUser, userLimiter } from "./route-common.js";

export interface AccountGoogleRouteDeps {
  accountService: Pick<AccountService, "disconnectGoogle">;
}

export const accountGoogleDisconnectRoute = createRoute({
  method: "post",
  path: "/api/account/google/disconnect",
  middleware: [userLimiter(time.ONE_MINUTE, 30)],
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: SuccessResponseSchema } },
      description: "Google disconnected (revoked upstream and unlinked locally)",
    },
    [httpStatus.UNAUTHORIZED]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Not authenticated",
    },
    [httpStatus.NOT_FOUND]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "No Google account is linked",
    },
  },
});

export function makeAccountGoogleDisconnectHandler(
  deps: AccountGoogleRouteDeps,
): RouteHandler<typeof accountGoogleDisconnectRoute, AppEnv> {
  return async (c) => {
    const user = requireUser(c);
    await deps.accountService.disconnectGoogle(user.id, c.req.raw.headers);

    return c.json({ success: true as const }, httpStatus.OK);
  };
}
