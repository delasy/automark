export const onboardingSetupSteps = ["address", "payment"] as const;

export type OnboardingSetupStep = (typeof onboardingSetupSteps)[number];

export type OnboardingFlowStep = "details" | OnboardingSetupStep;

export type OnboardingSetupOutcome = OnboardingSetupStep | "activated";

export interface OnboardingSetupState {
  activated: boolean;
  hasAddress: boolean;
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

export function resolveOnboardingSetup(
  state: Readonly<OnboardingSetupState>,
): OnboardingSetupOutcome {
  if (state.activated) {
    return "activated";
  }

  const furthest = state.hasAddress ? "payment" : "address";
  const { requested } = state;

  return requested === "address" ? requested : furthest;
}
