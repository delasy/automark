import { repositories } from "@automark/db";
import {
  CREDENTIAL_PROVIDER_ID,
  GOOGLE_PROVIDER_ID,
  httpStatus,
  time,
} from "@automark/shared/constants";
import type { OpenAPIHono } from "@hono/zod-openapi";
import { randomUUID } from "node:crypto";
import { env } from "../env.js";
import { requireE2eFixtureAccess, requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";

const E2E_GOOGLE_ACCOUNT_ROUTE = "/api/e2e/users/me/google-account";
const E2E_PASSWORD_ROUTE = "/api/e2e/users/me/password";

export function registerAccountE2eRoutes(app: OpenAPIHono<AppEnv>): void {
  if (!env.E2E) {
    return;
  }

  app.put(E2E_GOOGLE_ACCOUNT_ROUTE, userLimiter(time.ONE_MINUTE, 60), async (c) => {
    const user = requireUser(c);
    requireE2eFixtureAccess(c);

    await repositories.account.linkWithoutTokens({
      id: randomUUID(),
      accountId: `e2e-google-${user.id}`,
      providerId: GOOGLE_PROVIDER_ID,
      userId: user.id,
    });

    return c.json({ success: true as const }, httpStatus.OK);
  });

  app.delete(E2E_PASSWORD_ROUTE, userLimiter(time.ONE_MINUTE, 60), async (c) => {
    const user = requireUser(c);
    requireE2eFixtureAccess(c);

    await repositories.account.deleteForUserByProvider(user.id, CREDENTIAL_PROVIDER_ID);

    return c.json({ success: true as const }, httpStatus.OK);
  });
}
