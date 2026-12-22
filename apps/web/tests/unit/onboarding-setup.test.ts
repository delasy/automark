import { describe, expect, it } from "vitest";
import {
  parseOnboardingFlowStep,
  resolveOnboardingSetup,
  toSetupStep,
} from "../../src/lib/onboarding-setup";

describe("parseOnboardingFlowStep", () => {
  it("reads the details step and every setup step", () => {
    expect(parseOnboardingFlowStep("details")).toBe("details");
    expect(parseOnboardingFlowStep("plan")).toBe("plan");
    expect(parseOnboardingFlowStep("address")).toBe("address");
    expect(parseOnboardingFlowStep("payment")).toBe("payment");
  });

  it("drops a missing or unknown step", () => {
    expect(parseOnboardingFlowStep(null)).toBeNull();
    expect(parseOnboardingFlowStep("welcome")).toBeNull();
  });
});

describe("toSetupStep", () => {
  it("maps details and a missing step to no setup step", () => {
    expect(toSetupStep("details")).toBeNull();
    expect(toSetupStep(null)).toBeNull();
    expect(toSetupStep("address")).toBe("address");
  });
});

describe("resolveOnboardingSetup", () => {
  const empty = { activated: false, hasAddress: false, hasPlan: false, requested: null };

  it("lands an activated team on activated whatever it asked for", () => {
    expect(resolveOnboardingSetup({ ...empty, activated: true, requested: "plan" })).toBe(
      "activated",
    );
  });

  it("resumes at the furthest step the team has reached", () => {
    expect(resolveOnboardingSetup(empty)).toBe("plan");
    expect(resolveOnboardingSetup({ ...empty, hasPlan: true })).toBe("address");
    expect(resolveOnboardingSetup({ ...empty, hasAddress: true, hasPlan: true })).toBe("payment");
  });

  it("lets a team go back to an earlier step but never skip ahead", () => {
    const planned = { ...empty, hasPlan: true };

    expect(resolveOnboardingSetup({ ...planned, requested: "plan" })).toBe("plan");
    expect(resolveOnboardingSetup({ ...planned, requested: "payment" })).toBe("address");
  });
});
