import { describe, expect, it } from "vitest";
import { onboardingProgress } from "../../src/lib/onboarding-progress";

describe("onboardingProgress", () => {
  it("says nothing while address and payment are the only steps", () => {
    expect(onboardingProgress("address", ["address", "payment"])).toBeNull();
    expect(onboardingProgress("payment", ["address", "payment"])).toBeNull();
  });

  it("counts every step once there are more", () => {
    const steps = ["website", "profile", "address", "payment"];

    expect(steps.map((step) => onboardingProgress(step, steps))).toEqual([
      { count: 4, position: 1 },
      { count: 4, position: 2 },
      { count: 4, position: 3 },
      { count: 4, position: 4 },
    ]);
  });

  it("neither counts nor numbers the loading screen", () => {
    const steps = ["goals", "customer", "titles", "address", "payment"];

    expect(steps.map((step) => onboardingProgress(step, steps))).toEqual([
      { count: 4, position: 1 },
      null,
      { count: 4, position: 2 },
      { count: 4, position: 3 },
      { count: 4, position: 4 },
    ]);
  });
});
