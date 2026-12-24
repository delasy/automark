import type { OpenAPIHono } from "@hono/zod-openapi";
import { repositories } from "@huglead/db";
import { httpStatus, hugleadPlan, time } from "@huglead/shared/constants";
import {
  SeedTeamSubscriptionE2eBodySchema,
  type SeedTeamSubscriptionE2eBody,
} from "@huglead/shared/validators";
import { env } from "../env.js";
import {
  requireE2eFixtureAccess,
  requireJsonBody,
  requireTeamIdParam,
  requireUser,
} from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requireTeamOwner } from "../middlewares/team.middleware.js";

const E2E_LAPSED_ROUTE = "/api/e2e/teams/:teamId/lapsed";
const E2E_SUBSCRIPTION_ROUTE = "/api/e2e/teams/:teamId/subscription";

const LAPSED_SUBSCRIPTION: SeedTeamSubscriptionE2eBody = { status: "canceled" };

async function seedTeamSubscription(
  teamId: string,
  seed: SeedTeamSubscriptionE2eBody,
): Promise<void> {
  const currentPeriodStart = new Date();
  const currentPeriodEnd = new Date(currentPeriodStart);
  currentPeriodEnd.setUTCMonth(currentPeriodEnd.getUTCMonth() + 1);
  const pendingCancel = seed.pendingCancel ?? false;

  await repositories.teamSubscription.deleteByTeamId(teamId);
  await repositories.teamSubscription.create({
    teamId,
    plan: hugleadPlan.KEY,
    paddleSubscriptionId: `sub_e2e_${teamId}`,
    status: seed.status,
    billingInterval: hugleadPlan.INTERVAL,
    currentPeriodStart,
    currentPeriodEnd,
    pendingCancel,
    pendingEffectiveAt: pendingCancel ? currentPeriodEnd : null,
  });
}

export function registerTeamAccessE2eRoute(app: OpenAPIHono<AppEnv>): void {
  if (!env.E2E) {
    return;
  }

  app.put(E2E_LAPSED_ROUTE, userLimiter(time.ONE_MINUTE, 60), async (c) => {
    requireUser(c);
    requireE2eFixtureAccess(c);

    const teamId = requireTeamIdParam(c);
    await requireTeamOwner(c, teamId);
    await seedTeamSubscription(teamId, LAPSED_SUBSCRIPTION);

    return c.json({ success: true as const }, httpStatus.OK);
  });

  app.put(E2E_SUBSCRIPTION_ROUTE, userLimiter(time.ONE_MINUTE, 60), async (c) => {
    requireUser(c);
    requireE2eFixtureAccess(c);

    const teamId = requireTeamIdParam(c);
    const seed = await requireJsonBody(c, SeedTeamSubscriptionE2eBodySchema);
    await requireTeamOwner(c, teamId);
    await seedTeamSubscription(teamId, seed);

    return c.json({ success: true as const }, httpStatus.OK);
  });
}
