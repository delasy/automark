import {
  httpStatus,
  planCapExceededErrors,
  planCapResources,
  planLimits,
  selfServePlanKeys,
  type PlanCapResource,
  type PlanUsage,
  type SelfServeTeamPlanKey,
} from "@automark/shared/constants";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  getPlanCheckoutErrorMessage,
  getPlanMutationErrorMessage,
} from "../../src/components/teams/billing/plan/plan.util";
import { ApiError } from "../../src/lib/api-response";

interface CappedResource {
  cap: number;
  plan: SelfServeTeamPlanKey;
  resource: PlanCapResource;
}

interface CapRefusal extends CappedResource {
  trialing: boolean;
  usage: PlanUsage;
}

const cappedResources: ReadonlyArray<CappedResource> = selfServePlanKeys.flatMap((plan) =>
  planCapResources.flatMap((resource): ReadonlyArray<CappedResource> => {
    const cap = planLimits[plan][resource];
    return cap === null ? [] : [{ cap, plan, resource }];
  }),
);

const COUNT_MARGIN = 5;

const SMALLEST_THREE_DIGIT_COUNT = 100;

const largestFiniteCap = Math.max(...cappedResources.map(({ cap }) => cap));

const countsAroundCaps = fc.nat({ max: largestFiniteCap + COUNT_MARGIN });

const twoToThreeDigitCounts = fc.integer({
  min: SMALLEST_THREE_DIGIT_COUNT - COUNT_MARGIN,
  max: SMALLEST_THREE_DIGIT_COUNT + COUNT_MARGIN,
});

const usageCount = fc.oneof(countsAroundCaps, twoToThreeDigitCounts);

const capRefusal: fc.Arbitrary<CapRefusal> = fc.constantFrom(...cappedResources).chain((capped) =>
  fc
    .record({
      refusedCount: fc.oneof(fc.nat({ max: capped.cap }), usageCount),
      trialing: fc.boolean(),
      usage: fc.record({ members: usageCount }),
    })
    .map(({ refusedCount, trialing, usage }) => ({
      ...capped,
      trialing,
      usage: { ...usage, [capped.resource]: refusedCount },
    })),
);

function refusalError(refusal: CapRefusal): ApiError {
  return new ApiError(planCapExceededErrors[refusal.resource], httpStatus.CONFLICT);
}

function figuresIn(message: string): ReadonlyArray<number> {
  return (message.match(/\d+/gu) ?? []).map(Number);
}

function expectedFigures(refusal: CapRefusal): ReadonlyArray<number> {
  const count = refusal.usage[refusal.resource];
  return count > refusal.cap ? [count, refusal.cap] : [refusal.cap];
}

function checkoutMessage(refusal: CapRefusal): string {
  return getPlanCheckoutErrorMessage(refusalError(refusal), refusal.plan, refusal.usage);
}

function planChangeMessage(refusal: CapRefusal): string {
  return getPlanMutationErrorMessage(refusalError(refusal), "Failed to change plan", {
    plan: refusal.plan,
    trialing: refusal.trialing,
    usage: refusal.usage,
  });
}

describe("plan cap refusal messages", () => {
  it("quote the team's cached count at checkout only when it exceeds the refused cap, and otherwise state the cap alone", () => {
    fc.assert(
      fc.property(capRefusal, (refusal) => {
        expect(figuresIn(checkoutMessage(refusal))).toEqual(expectedFigures(refusal));
      }),
    );
  });

  it("quote the team's cached count on a plan change only when it exceeds the refused cap, and otherwise state the cap alone", () => {
    fc.assert(
      fc.property(capRefusal, (refusal) => {
        expect(figuresIn(planChangeMessage(refusal))).toEqual(expectedFigures(refusal));
      }),
    );
  });

  it("never point a trial's member-cap refusal at pending invites, which a trial change does not count", () => {
    fc.assert(
      fc.property(capRefusal, (refusal) => {
        fc.pre(refusal.trialing && refusal.resource === "members");

        expect(planChangeMessage(refusal)).not.toMatch(/invite/iu);
      }),
    );
  });
});
