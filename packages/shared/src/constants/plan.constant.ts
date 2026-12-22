import { planKeys, type billingIntervals } from "@automark/storage-values";
import { errors, type ErrorCode } from "./error.constant.js";

export {
  accessibleSubscriptionStatuses,
  billingIntervals,
  planKeys,
} from "@automark/storage-values";

export type TeamPlanKey = (typeof planKeys)[number];

export type BillingInterval = (typeof billingIntervals)[number];

export const selfServePlanKeys = ["solo", "team", "business"] as const;

export type SelfServeTeamPlanKey = (typeof selfServePlanKeys)[number];

export const planLabels: Readonly<Record<TeamPlanKey, string>> = {
  solo: "Solo",
  team: "Team",
  business: "Business",
  enterprise: "Enterprise",
} as const;

export const planRank: Readonly<Record<TeamPlanKey, number>> = {
  solo: 0,
  team: 1,
  business: 2,
  enterprise: 3,
} as const;

export interface TeamPlanLimits {
  members: number | null;
}

// null means no cap. Add a key here to cap another resource per plan.
export const planLimits: Readonly<Record<TeamPlanKey, TeamPlanLimits>> = {
  solo: { members: 1 },
  team: { members: 5 },
  business: { members: 25 },
  enterprise: { members: null },
} as const;

export interface PlanPrice {
  amount: number;
  currency: string;
}

// Placeholder prices for the e2e fixture. Live prices come from the Paddle product
// PADDLE_TEAM_PLAN_PRODUCT_ID, one price per lookup key `${plan}_${interval}` plus a
// `${plan}_${interval}_trial` twin with a 7-day trial.
export const planPrices: Readonly<
  Record<SelfServeTeamPlanKey, Readonly<{ monthly: PlanPrice; annual: PlanPrice }>>
> = {
  solo: {
    monthly: { amount: 10, currency: "USD" },
    annual: { amount: 100, currency: "USD" },
  },
  team: {
    monthly: { amount: 50, currency: "USD" },
    annual: { amount: 500, currency: "USD" },
  },
  business: {
    monthly: { amount: 200, currency: "USD" },
    annual: { amount: 2000, currency: "USD" },
  },
} as const;

export function isSelfServePlan(plan: TeamPlanKey): plan is SelfServeTeamPlanKey {
  const keys: ReadonlyArray<TeamPlanKey> = selfServePlanKeys;
  return keys.includes(plan);
}

export type PlanCapResource = keyof TeamPlanLimits;

export const planCapResources: ReadonlyArray<PlanCapResource> = ["members"];

export const planCapExceededErrors: Readonly<Record<PlanCapResource, ErrorCode>> = {
  members: errors.PLAN_MEMBER_CAP_EXCEEDED,
};

function smallerCap(current: number | null, scheduled: number | null): number | null {
  if (current === null) {
    return scheduled;
  }

  return scheduled === null ? current : Math.min(current, scheduled);
}

export function heldPlanLimits(plan: TeamPlanKey, scheduledPlan: TeamPlanKey): TeamPlanLimits {
  const current = planLimits[plan];
  const scheduled = planLimits[scheduledPlan];

  return {
    members: smallerCap(current.members, scheduled.members),
  };
}

export function isPlanLimitReached(count: number, cap: number | null): boolean {
  return cap !== null && count >= cap;
}

export type PlanUsage = Readonly<Record<PlanCapResource, number>>;

export interface PlanCapOverflow {
  resource: PlanCapResource;
  count: number;
  cap: number;
}

export function findPlanCapOverflow(plan: TeamPlanKey, usage: PlanUsage): PlanCapOverflow | null {
  for (const resource of planCapResources) {
    const cap = planLimits[plan][resource];
    const count = usage[resource];

    if (cap !== null && count > cap) {
      return { resource, count, cap };
    }
  }

  return null;
}

function raisesCap(candidate: number | null, current: number | null): boolean {
  if (current === null) {
    return false;
  }

  return candidate === null || candidate > current;
}

export function nextPlanUp(plan: TeamPlanKey, resource: PlanCapResource): TeamPlanKey {
  const current = planLimits[plan][resource];

  for (const candidate of selfServePlanKeys) {
    if (
      planRank[candidate] > planRank[plan] &&
      raisesCap(planLimits[candidate][resource], current)
    ) {
      return candidate;
    }
  }

  return "enterprise";
}
