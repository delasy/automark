import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { OnboardingSetupState, OnboardingSetupStep } from "../../src/utils/onboarding.util.js";
import { resolveOnboardingSetup, toSetupStep } from "../../src/utils/onboarding.util.js";

describe("toSetupStep", () => {
  it("drops the step that belongs to the unsaved team form", () => {
    expect(toSetupStep("details")).toBeNull();
    expect(toSetupStep(null)).toBeNull();
  });

  it("keeps the steps that belong to a persisted team", () => {
    expect(toSetupStep("plan")).toBe("plan");
    expect(toSetupStep("address")).toBe("address");
    expect(toSetupStep("payment")).toBe("payment");
  });
});

const setupSteps: readonly OnboardingSetupStep[] = ["plan", "address", "payment"];

const pendingState: fc.Arbitrary<OnboardingSetupState> = fc.record({
  activated: fc.constant(false),
  hasAddress: fc.boolean(),
  hasPlan: fc.boolean(),
  requested: fc.option(fc.constantFrom(...setupSteps), { nil: null }),
});

function furthestIndex({ hasAddress, hasPlan }: OnboardingSetupState): number {
  if (!hasPlan) {
    return 0;
  }

  return hasAddress ? 2 : 1;
}

describe("resolveOnboardingSetup", () => {
  it("resumes at the first step that is still incomplete", () => {
    const base = { activated: false, requested: null } as const;

    expect(resolveOnboardingSetup({ ...base, hasAddress: false, hasPlan: false })).toBe("plan");
    expect(resolveOnboardingSetup({ ...base, hasAddress: false, hasPlan: true })).toBe("address");
    expect(resolveOnboardingSetup({ ...base, hasAddress: true, hasPlan: true })).toBe("payment");
  });

  it("sends a team that has an address but no plan back to the plan step", () => {
    expect(
      resolveOnboardingSetup({
        activated: false,
        hasAddress: true,
        hasPlan: false,
        requested: null,
      }),
    ).toBe("plan");
  });

  it("honours a step the viewer navigated back to", () => {
    expect(
      resolveOnboardingSetup({
        activated: false,
        hasAddress: true,
        hasPlan: true,
        requested: "plan",
      }),
    ).toBe("plan");
  });

  it("redirects only to a step that resolves to itself, so a redirect never loops", () => {
    fc.assert(
      fc.property(pendingState, (state) => {
        const outcome = resolveOnboardingSetup(state);

        expect(outcome).not.toBe("activated");
        expect(
          resolveOnboardingSetup({ ...state, requested: outcome as OnboardingSetupStep }),
        ).toBe(outcome);
      }),
    );
  });

  it("never lets a link skip past unfinished work", () => {
    fc.assert(
      fc.property(pendingState, (state) => {
        const outcome = resolveOnboardingSetup(state) as OnboardingSetupStep;

        expect(setupSteps.indexOf(outcome)).toBeLessThanOrEqual(furthestIndex(state));
      }),
    );
  });

  it("reports an activated team as activated whatever step the url asks for", () => {
    fc.assert(
      fc.property(pendingState, (state) => {
        expect(resolveOnboardingSetup({ ...state, activated: true })).toBe("activated");
      }),
    );
  });
});
