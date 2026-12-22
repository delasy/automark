import type { OnboardingStep } from "../constants/route.constant.js";

export type OnboardingSetupStep = Exclude<OnboardingStep, "details">;

export type OnboardingSetupOutcome = OnboardingSetupStep | "activated";

export interface OnboardingSetupState {
  activated: boolean;
  hasAddress: boolean;
  hasPlan: boolean;
  requested: OnboardingSetupStep | null;
}

const setupStepOrder: readonly OnboardingSetupStep[] = ["plan", "address", "payment"];

export function toSetupStep(step: OnboardingStep | null): OnboardingSetupStep | null {
  return step === null || step === "details" ? null : step;
}

function furthestSetupStep({
  hasAddress,
  hasPlan,
}: Pick<OnboardingSetupState, "hasAddress" | "hasPlan">): OnboardingSetupStep {
  if (!hasPlan) {
    return "plan";
  }

  return hasAddress ? "payment" : "address";
}

export function resolveOnboardingSetup({
  activated,
  hasAddress,
  hasPlan,
  requested,
}: Readonly<OnboardingSetupState>): OnboardingSetupOutcome {
  if (activated) {
    return "activated";
  }

  const furthest = furthestSetupStep({ hasAddress, hasPlan });

  if (requested === null) {
    return furthest;
  }

  return setupStepOrder.indexOf(requested) > setupStepOrder.indexOf(furthest)
    ? furthest
    : requested;
}
