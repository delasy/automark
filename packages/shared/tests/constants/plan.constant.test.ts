import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  findPlanCapOverflow,
  heldPlanLimits,
  isPlanLimitReached,
  isSelfServePlan,
  nextPlanUp,
  planKeys,
  planLabels,
  planLimits,
  planPrices,
  planRank,
  selfServePlanKeys,
  type PlanCapResource,
  type TeamPlanKey,
} from "../../src/constants/plan.constant.js";

const RESOURCES: readonly PlanCapResource[] = ["members"];

const plan = fc.constantFrom(...planKeys);
const resource = fc.constantFrom(...RESOURCES);
const cap = fc.option(fc.nat({ max: 50 }), { nil: null });
const usage = fc.record({ members: fc.nat({ max: 40 }) });

function capValue(value: number | null): number {
  return value ?? Number.POSITIVE_INFINITY;
}

function capOf(planKey: TeamPlanKey, capResource: PlanCapResource): number {
  return capValue(planLimits[planKey][capResource]);
}

describe("plan catalog", () => {
  it("ranks the plans in the order they are listed, with a label and limits for each", () => {
    const ranks = planKeys.map((planKey) => planRank[planKey]);

    expect(ranks).toEqual(ranks.toSorted((a, b) => a - b));
    expect(new Set(ranks).size).toBe(planKeys.length);

    for (const planKey of planKeys) {
      expect(planLabels[planKey].length, planKey).toBeGreaterThan(0);
      expect(planLimits[planKey], planKey).toBeDefined();
    }
  });

  it("never lowers a cap on a higher-ranked plan", () => {
    fc.assert(
      fc.property(plan, plan, resource, (a, b, capResource) => {
        fc.pre(planRank[a] < planRank[b]);

        expect(capOf(b, capResource)).toBeGreaterThanOrEqual(capOf(a, capResource));
      }),
    );
  });

  it("lets a team buy every plan but the highest on its own, which takes a sales conversation", () => {
    const highest = planKeys.toSorted((a, b) => planRank[b] - planRank[a])[0];

    for (const planKey of planKeys) {
      expect(isSelfServePlan(planKey), planKey).toBe(planKey !== highest);
    }

    expect(selfServePlanKeys.every(isSelfServePlan)).toBe(true);
  });
});

describe("planPrices", () => {
  it("prices every self-serve plan for both intervals, never below a lower-ranked plan", () => {
    for (const planKey of selfServePlanKeys) {
      for (const interval of ["monthly", "annual"] as const) {
        expect(planPrices[planKey][interval].amount, planKey).toBeGreaterThan(0);
      }
    }

    fc.assert(
      fc.property(
        fc.constantFrom(...selfServePlanKeys),
        fc.constantFrom(...selfServePlanKeys),
        (a, b) => {
          fc.pre(planRank[a] < planRank[b]);

          expect(planPrices[b].monthly.amount).toBeGreaterThanOrEqual(planPrices[a].monthly.amount);
        },
      ),
    );
  });
});

describe("isPlanLimitReached", () => {
  it("blocks once the count reaches the cap, and never on a null cap", () => {
    fc.assert(
      fc.property(fc.nat({ max: 100 }), cap, (count, limit) => {
        expect(isPlanLimitReached(count, limit)).toBe(count >= capValue(limit));
      }),
    );
  });
});

describe("findPlanCapOverflow", () => {
  it("reports the first cap the team is over", () => {
    fc.assert(
      fc.property(plan, usage, (planKey, used) => {
        const over = RESOURCES.find(
          (capResource) => used[capResource] > capOf(planKey, capResource),
        );

        expect(findPlanCapOverflow(planKey, used)).toEqual(
          over === undefined
            ? null
            : { resource: over, count: used[over], cap: planLimits[planKey][over] },
        );
      }),
    );
  });
});

describe("heldPlanLimits", () => {
  it("holds a team to the smaller of its current and scheduled plan's caps, unlimited only if both are", () => {
    fc.assert(
      fc.property(plan, plan, (current, scheduled) => {
        const held = heldPlanLimits(current, scheduled);

        for (const capResource of RESOURCES) {
          expect(capValue(held[capResource])).toBe(
            Math.min(capOf(current, capResource), capOf(scheduled, capResource)),
          );
        }
      }),
    );
  });
});

describe("nextPlanUp", () => {
  it("offers the cheapest higher self-serve plan that raises the cap, else enterprise", () => {
    fc.assert(
      fc.property(plan, resource, (planKey, capResource) => {
        const raising = selfServePlanKeys
          .filter((candidate) => planRank[candidate] > planRank[planKey])
          .filter((candidate) => capOf(candidate, capResource) > capOf(planKey, capResource))
          .toSorted((a, b) => planRank[a] - planRank[b]);

        expect(nextPlanUp(planKey, capResource)).toBe(raising[0] ?? "enterprise");
      }),
    );
  });
});
