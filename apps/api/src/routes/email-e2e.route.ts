import { repositories } from "@automark/db";
import { errors, httpStatus, time } from "@automark/shared/constants";
import type { E2eEmailListResponse } from "@automark/shared/dtos";
import type { OpenAPIHono } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";
import * as z from "zod";
import { env } from "../env.js";
import { requireE2eFixtureAccess, requireUser } from "../lib/context.js";
import { listE2eEmails } from "../lib/e2e-outbox.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";

const E2E_EMAILS_ROUTE = "/api/e2e/emails";
const E2E_EMAIL_UNVERIFIED_ROUTE = "/api/e2e/users/me/email-unverified";

const RecipientSchema = z.email();

export function registerEmailE2eRoutes(app: OpenAPIHono<AppEnv>): void {
  if (!env.E2E) {
    return;
  }

  app.get(E2E_EMAILS_ROUTE, userLimiter(time.ONE_MINUTE, 60), (c) => {
    requireUser(c);
    requireE2eFixtureAccess(c);

    const recipient = RecipientSchema.safeParse(c.req.query("to"));

    if (!recipient.success) {
      throw new HTTPException(httpStatus.BAD_REQUEST, { message: errors.INVALID_DATA });
    }

    const body: E2eEmailListResponse = { success: true, data: listE2eEmails(recipient.data) };
    return c.json(body, httpStatus.OK);
  });

  app.post(E2E_EMAIL_UNVERIFIED_ROUTE, userLimiter(time.ONE_MINUTE, 60), async (c) => {
    const user = requireUser(c);
    requireE2eFixtureAccess(c);

    await repositories.user.setEmailVerified(user.id, false);

    return c.json({ success: true as const }, httpStatus.OK);
  });
}
