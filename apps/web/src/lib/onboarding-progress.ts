const CHECKOUT_STEPS: ReadonlySet<string> = new Set(["address", "payment"]);

export interface OnboardingProgressState {
  count: number;
  position: number;
}

export function onboardingProgress(
  step: string,
  steps: readonly string[],
): OnboardingProgressState | null {
  return steps.every((candidate) => CHECKOUT_STEPS.has(candidate))
    ? null
    : { count: steps.length, position: steps.indexOf(step) + 1 };
}
