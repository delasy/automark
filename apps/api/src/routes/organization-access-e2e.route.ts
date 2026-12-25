import type { OpenAPIHono } from "@hono/zod-openapi";
import { repositories } from "@huglead/db";
import { httpStatus, hugleadPlan, time } from "@huglead/shared/constants";
import {
  SeedOrganizationSubscriptionE2eBodySchema,
  type SeedOrganizationSubscriptionE2eBody,
} from "@huglead/shared/validators";
import { env } from "../env.js";
import {
  requireE2eFixtureAccess,
  requireJsonBody,
  requireOrganizationIdParam,
  requireUser,
} from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requireOrganizationOwner } from "../middlewares/organization.middleware.js";

const E2E_LAPSED_ROUTE = "/api/e2e/organizations/:organizationId/lapsed";
const E2E_SUBSCRIPTION_ROUTE = "/api/e2e/organizations/:organizationId/subscription";

const LAPSED_SUBSCRIPTION: SeedOrganizationSubscriptionE2eBody = { status: "canceled" };

async function seedOrganizationSubscription(
  organizationId: string,
  seed: SeedOrganizationSubscriptionE2eBody,
): Promise<void> {
  const currentPeriodStart = new Date();
  const currentPeriodEnd = new Date(currentPeriodStart);
  currentPeriodEnd.setUTCMonth(currentPeriodEnd.getUTCMonth() + 1);
  const pendingCancel = seed.pendingCancel ?? false;

  await repositories.organizationSubscription.deleteByOrganizationId(organizationId);
  await repositories.organizationSubscription.create({
    organizationId,
    plan: hugleadPlan.STORED_KEY,
    paddleSubscriptionId: `sub_e2e_${organizationId}`,
    status: seed.status,
    billingInterval: hugleadPlan.INTERVAL,
    currentPeriodStart,
    currentPeriodEnd,
    pendingCancel,
    pendingEffectiveAt: pendingCancel ? currentPeriodEnd : null,
  });
}

export function registerOrganizationAccessE2eRoute(app: OpenAPIHono<AppEnv>): void {
  if (!env.E2E) {
    return;
  }

  app.put(E2E_LAPSED_ROUTE, userLimiter(time.ONE_MINUTE, 60), async (c) => {
    requireUser(c);
    requireE2eFixtureAccess(c);

    const organizationId = requireOrganizationIdParam(c);
    await requireOrganizationOwner(c, organizationId);
    await seedOrganizationSubscription(organizationId, LAPSED_SUBSCRIPTION);

    return c.json({ success: true as const }, httpStatus.OK);
  });

  app.put(E2E_SUBSCRIPTION_ROUTE, userLimiter(time.ONE_MINUTE, 60), async (c) => {
    requireUser(c);
    requireE2eFixtureAccess(c);

    const organizationId = requireOrganizationIdParam(c);
    const seed = await requireJsonBody(c, SeedOrganizationSubscriptionE2eBodySchema);
    await requireOrganizationOwner(c, organizationId);
    await seedOrganizationSubscription(organizationId, seed);

    return c.json({ success: true as const }, httpStatus.OK);
  });
}
