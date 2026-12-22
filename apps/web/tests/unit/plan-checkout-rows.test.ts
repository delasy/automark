import {
  type BillingInterval,
  billingIntervals,
  planCapResources,
  planLimits,
  type PlanUsage,
  selfServePlanKeys,
  type SelfServeTeamPlanKey,
} from "@automark/shared/constants";
import type {
  PlanIntervalPricesDto,
  SelfServePlanPricesDto,
  TeamPlanPriceDto,
} from "@automark/shared/dtos";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  getPlanCheckoutRows,
  type PlanCheckoutRowState,
} from "../../src/components/teams/billing/plan/plan.util";

const CHEAPEST_PLAN_COMPARISON_RUNS = 1000;

interface CheckoutState {
  interval: BillingInterval;
  prices: SelfServePlanPricesDto;
  usage: PlanUsage;
}

const price: fc.Arbitrary<TeamPlanPriceDto> = fc.record({
  amount: fc.integer({ min: 1, max: 3000 }),
  currency: fc.constant("USD"),
});

const intervalPrices: fc.Arbitrary<PlanIntervalPricesDto> = fc.record({
  annual: fc.option(price, { freq: 3, nil: null }),
  monthly: fc.option(price, { freq: 3, nil: null }),
});

const usageWithinSoloCaps: fc.Arbitrary<PlanUsage> = fc.record({
  members: fc.nat({ max: 1 }),
});

const anyUsage: fc.Arbitrary<PlanUsage> = fc.record({
  members: fc.oneof(fc.nat({ max: 8 }), fc.integer({ min: 20, max: 30 })),
});

const checkoutState: fc.Arbitrary<CheckoutState> = fc.record({
  interval: fc.constantFrom(...billingIntervals),
  prices: fc.record({
    business: intervalPrices,
    solo: intervalPrices,
    team: intervalPrices,
  }),
  usage: fc.oneof(usageWithinSoloCaps, anyUsage),
});

function checkoutRows(state: CheckoutState): ReadonlyArray<PlanCheckoutRowState> {
  return getPlanCheckoutRows(selfServePlanKeys, state.prices, state.interval, state.usage);
}

function fitsCaps(plan: SelfServeTeamPlanKey, usage: PlanUsage): boolean {
  return planCapResources.every((resource) => {
    const cap = planLimits[plan][resource];
    return cap === null || usage[resource] <= cap;
  });
}

function cyclePriceAmount(state: CheckoutState, plan: SelfServeTeamPlanKey): number | null {
  const prices = state.prices[plan];
  const price = state.interval === "year" ? prices.annual : prices.monthly;
  return price === null ? null : price.amount;
}

function isBuyable(state: CheckoutState, plan: SelfServeTeamPlanKey): boolean {
  return fitsCaps(plan, state.usage) && cyclePriceAmount(state, plan) !== null;
}

interface PricedPlan {
  amount: number;
  plan: SelfServeTeamPlanKey;
}

function cheapestBuyable(state: CheckoutState): SelfServeTeamPlanKey | null {
  const buyable = selfServePlanKeys.flatMap((plan): ReadonlyArray<PricedPlan> => {
    const amount = cyclePriceAmount(state, plan);
    return amount !== null && fitsCaps(plan, state.usage) ? [{ amount, plan }] : [];
  });

  return [...buyable].sort((a, b) => a.amount - b.amount).at(0)?.plan ?? null;
}

function teamIsBuyable(state: CheckoutState): boolean {
  return isBuyable(state, "team");
}

describe("getPlanCheckoutRows", () => {
  it("lists every self-serve plan in rank order, whatever the team's usage and prices", () => {
    fc.assert(
      fc.property(checkoutState, (state) => {
        expect(checkoutRows(state).map((row) => row.plan)).toEqual(selfServePlanKeys);
      }),
    );
  });

  it("makes a row unbuyable, with a reason only for an exceeded cap, exactly when the team exceeds its caps or it has no price for the cycle", () => {
    fc.assert(
      fc.property(checkoutState, (state) => {
        for (const row of checkoutRows(state)) {
          expect(row.buyable).toBe(isBuyable(state, row.plan));
          expect(row.hint === null).toBe(fitsCaps(row.plan, state.usage));
          expect(row.price?.amount ?? null).toBe(cyclePriceAmount(state, row.plan));
        }
      }),
    );
  });

  it("gives at most one row the primary button, and marks only the Team row recommended and only while it holds that button", () => {
    fc.assert(
      fc.property(checkoutState, (state) => {
        const rows = checkoutRows(state);

        expect(rows.filter((row) => row.primary).length).toBeLessThanOrEqual(1);
        for (const row of rows.filter((candidate) => candidate.recommended)) {
          expect(row.plan).toBe("team");
          expect(row.primary).toBe(true);
        }
      }),
    );
  });

  it("gives Team the primary button and the recommended mark whenever Team is buyable", () => {
    fc.assert(
      fc.property(checkoutState, (state) => {
        fc.pre(teamIsBuyable(state));
        const team = checkoutRows(state).find((row) => row.plan === "team");

        expect(team?.primary).toBe(true);
        expect(team?.recommended).toBe(true);
      }),
    );
  });

  it("gives the primary button to the cheapest buyable plan, or to no row, and marks no row recommended when Team is unbuyable", () => {
    fc.assert(
      fc.property(checkoutState, (state) => {
        fc.pre(!teamIsBuyable(state));
        const rows = checkoutRows(state);
        const primary = rows.find((row) => row.primary);

        expect(primary?.plan ?? null).toBe(cheapestBuyable(state));
        expect(rows.some((row) => row.recommended)).toBe(false);
      }),
      { numRuns: CHEAPEST_PLAN_COMPARISON_RUNS },
    );
  });
});
