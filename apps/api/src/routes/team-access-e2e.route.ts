import { repositories } from "@automark/db";
import { httpStatus, time, type BillingInterval } from "@automark/shared/constants";
import {
  SeedTeamSubscriptionE2eBodySchema,
  type SeedTeamSubscriptionE2eBody,
} from "@automark/shared/validators";
import type { OpenAPIHono } from "@hono/zod-openapi";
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

const LAPSED_SUBSCRIPTION: SeedTeamSubscriptionE2eBody = { status: "canceled", plan: "team" };

function periodEndAfter(start: Date, interval: BillingInterval): Date {
  const end = new Date(start);

  if (interval === "year") {
    end.setUTCFullYear(end.getUTCFullYear() + 1);
  } else {
    end.setUTCMonth(end.getUTCMonth() + 1);
  }

  return end;
}

async function seedTeamSubscription(
  teamId: string,
  seed: SeedTeamSubscriptionE2eBody,
): Promise<void> {
  const interval = seed.interval ?? "month";
  const currentPeriodStart = new Date();
  const currentPeriodEnd = periodEndAfter(currentPeriodStart, interval);
  const pendingCancel = seed.pendingCancel ?? false;

  await repositories.teamSubscription.deleteByTeamId(teamId);
  await repositories.teamSubscription.create({
    teamId,
    plan: seed.plan,
    paddleSubscriptionId: `sub_e2e_${teamId}`,
    status: seed.status,
    billingInterval: interval,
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
