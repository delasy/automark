import { repositories } from "@automark/db";
import { errors, httpStatus, time } from "@automark/shared/constants";
import type { InviteTokenResponse } from "@automark/shared/dtos";
import type { OpenAPIHono } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";
import { env } from "../env.js";
import { requireE2eFixtureAccess, requireInviteIdParam, requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";

const E2E_INVITE_TOKEN_ROUTE = "/api/e2e/invites/:inviteId/token";

export function registerInviteTokenE2eRoute(app: OpenAPIHono<AppEnv>): void {
  if (!env.E2E) {
    return;
  }

  app.get(E2E_INVITE_TOKEN_ROUTE, userLimiter(time.ONE_MINUTE, 60), async (c) => {
    const user = requireUser(c);
    requireE2eFixtureAccess(c);

    const inviteId = requireInviteIdParam(c);
    const invite = await repositories.teamInvite.findById(inviteId);

    if (invite === null || invite.invitedById !== user.id || invite.acceptedAt !== null) {
      throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
    }

    const body: InviteTokenResponse = { success: true, data: { token: invite.token } };
    return c.json(body, httpStatus.OK);
  });
}
