export const onboardingSetupSteps = ["plan", "address", "payment"] as const;

export type OnboardingSetupStep = (typeof onboardingSetupSteps)[number];

export type OnboardingFlowStep = "details" | OnboardingSetupStep;

export type OnboardingSetupOutcome = OnboardingSetupStep | "activated";

export interface OnboardingSetupState {
  activated: boolean;
  hasAddress: boolean;
  hasPlan: boolean;
  requested: OnboardingSetupStep | null;
}

export function parseOnboardingFlowStep(value: string | null): OnboardingFlowStep | null {
  return value === "details"
    ? value
    : (onboardingSetupSteps.find((step) => step === value) ?? null);
}

export function toSetupStep(step: OnboardingFlowStep | null): OnboardingSetupStep | null {
  return step === "details" ? null : step;
}

function furthestSetupStep({ hasAddress, hasPlan }: OnboardingSetupState): OnboardingSetupStep {
  if (!hasPlan) {
    return "plan";
  }

  return hasAddress ? "payment" : "address";
}

export function resolveOnboardingSetup(
  state: Readonly<OnboardingSetupState>,
): OnboardingSetupOutcome {
  if (state.activated) {
    return "activated";
  }

  const furthest = furthestSetupStep(state);
  const { requested } = state;

  if (requested === null) {
    return furthest;
  }

  return onboardingSetupSteps.indexOf(requested) > onboardingSetupSteps.indexOf(furthest)
    ? furthest
    : requested;
}
