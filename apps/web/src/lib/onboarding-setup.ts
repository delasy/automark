import type { OnboardingStep } from "@huglead/shared/constants";

export type OnboardingSetupOutcome = OnboardingStep | "confirming";

export interface OnboardingSetupState {
  confirming: boolean;
  editingAddress: boolean;
  hasAddress: boolean;
}

export function resolveOnboardingSetup({
  confirming,
  editingAddress,
  hasAddress,
}: Readonly<OnboardingSetupState>): OnboardingSetupOutcome {
  if (confirming) {
    return "confirming";
  }

  return hasAddress && !editingAddress ? "payment" : "address";
}
