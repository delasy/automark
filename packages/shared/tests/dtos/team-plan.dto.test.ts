import {
  BillingIntervalSchema,
  TeamPlanKeySchema,
  TeamPlanStatusSchema,
} from "@automark/storage-values";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { planKeys, selfServePlanKeys } from "../../src/constants/plan.constant.js";
import {
  PlanCatalogSchema,
  PlanLimitReachedResponseSchema,
  TeamAccessStateSchema,
  TeamPlanSchema,
  toPlanCatalogDto,
  toPlanLimitReachedResponseDto,
  toTeamPlanDto,
  type PlanIntervalPricesDto,
  type SelfServePlanPricesDto,
  type TeamPlanViewInput,
} from "../../src/dtos/team-plan.dto.js";

const instant = fc.date({
  max: new Date("2099-12-31T23:59:59.999Z"),
  min: new Date("2000-01-01T00:00:00.000Z"),
  noInvalidDate: true,
});
const plan = fc.constantFrom(...TeamPlanKeySchema.options);
const interval = fc.constantFrom(...BillingIntervalSchema.options);
const cap = fc.option(fc.nat({ max: 1_000 }), { nil: null });
const price = fc.option(
  fc.record({ amount: fc.nat({ max: 100_000 }), currency: fc.constantFrom("USD", "EUR", "GBP") }),
  { nil: null },
);
const intervalPrices: fc.Arbitrary<PlanIntervalPricesDto> = fc.record({
  annual: price,
  monthly: price,
});
const selfServePrices: fc.Arbitrary<SelfServePlanPricesDto> = fc.record({
  business: intervalPrices,
  solo: intervalPrices,
  team: intervalPrices,
});

const view: fc.Arbitrary<TeamPlanViewInput> = fc.record({
  accessState: fc.constantFrom(...TeamAccessStateSchema.options),
  billingInterval: fc.option(interval, { nil: null }),
  currentPeriodEnd: fc.option(instant, { nil: null }),
  currentPeriodStart: fc.option(instant, { nil: null }),
  limits: fc.option(fc.record({ members: cap }), { nil: null }),
  memberCount: fc.nat({ max: 1_000 }),
  onboardingBillingInterval: fc.option(interval, { nil: null }),
  onboardingPlan: fc.option(plan, { nil: null }),
  pendingChange: fc.option(
    fc.record({
      cancel: fc.boolean(),
      effectiveAt: instant,
      interval: fc.option(interval, { nil: null }),
      plan: fc.option(plan, { nil: null }),
    }),
    { nil: null },
  ),
  plan: fc.option(plan, { nil: null }),
  status: fc.option(fc.constantFrom(...TeamPlanStatusSchema.options), { nil: null }),
  trialEligible: fc.boolean(),
});

function isoOrNull(value: Date | null): string | null {
  return value === null ? null : value.toISOString();
}

describe("toTeamPlanDto", () => {
  it("shows any team's plan, prices and the viewer's rights as a plan the schema accepts, with ISO timestamps", () => {
    fc.assert(
      fc.property(view, fc.boolean(), selfServePrices, (input, canManage, prices) => {
        const dto = toTeamPlanDto(input, canManage, prices);

        expect(dto).toEqual({
          accessState: input.accessState,
          billingInterval: input.billingInterval,
          canManage,
          currentPeriodEnd: isoOrNull(input.currentPeriodEnd),
          currentPeriodStart: isoOrNull(input.currentPeriodStart),
          limits: input.limits,
          memberCount: input.memberCount,
          onboardingBillingInterval: input.onboardingBillingInterval,
          onboardingPlan: input.onboardingPlan,
          pendingChange:
            input.pendingChange === null
              ? null
              : {
                  cancel: input.pendingChange.cancel,
                  effectiveAt: input.pendingChange.effectiveAt.toISOString(),
                  interval: input.pendingChange.interval,
                  plan: input.pendingChange.plan,
                },
          plan: input.plan,
          prices,
          status: input.status,
          trialEligible: input.trialEligible,
        });
        expect(TeamPlanSchema.safeParse(dto).success).toBe(true);
      }),
    );
  });
});

describe("toPlanCatalogDto", () => {
  it("lists every plan in rank order, self-serve plans with their provider prices and the rest unpriced", () => {
    const selfServe: readonly string[] = selfServePlanKeys;

    fc.assert(
      fc.property(selfServePrices, (prices) => {
        const dto = toPlanCatalogDto(prices);

        expect(dto.plans.map((entry) => entry.plan)).toEqual([...planKeys]);
        for (const entry of dto.plans) {
          expect(entry.prices).toEqual(
            selfServe.includes(entry.plan)
              ? prices[entry.plan as keyof SelfServePlanPricesDto]
              : { annual: null, monthly: null },
          );
        }
        expect(PlanCatalogSchema.safeParse(dto).success).toBe(true);
      }),
    );
  });
});

describe("toPlanLimitReachedResponseDto", () => {
  it("names only the plan when the plan's own cap refused", () => {
    const dto = toPlanLimitReachedResponseDto("team", null);

    expect(dto).toEqual({ success: false, message: "PLAN_LIMIT_REACHED", plan: "team" });
    expect(dto).not.toHaveProperty("scheduledDowngrade");
    expect(PlanLimitReachedResponseSchema.safeParse(dto).success).toBe(true);
  });

  it("carries the scheduled downgrade when its smaller cap refused", () => {
    const dto = toPlanLimitReachedResponseDto("business", {
      plan: "team",
      effectiveAt: new Date("2026-08-01T00:00:00.000Z"),
    });

    expect(dto).toEqual({
      success: false,
      message: "PLAN_LIMIT_REACHED",
      plan: "business",
      scheduledDowngrade: { plan: "team", effectiveAt: "2026-08-01T00:00:00.000Z" },
    });
    expect(PlanLimitReachedResponseSchema.safeParse(dto).success).toBe(true);
  });
});
