const CHECKOUT_STEPS: ReadonlySet<string> = new Set(["address", "payment"]);
const LOADING_STEP = "customer";

export interface OnboardingProgressState {
  count: number;
  position: number;
}

export function onboardingProgress(
  step: string,
  steps: readonly string[],
): OnboardingProgressState | null {
  const counted = steps.filter((candidate) => candidate !== LOADING_STEP);

  return step === LOADING_STEP || counted.every((candidate) => CHECKOUT_STEPS.has(candidate))
    ? null
    : { count: counted.length, position: counted.indexOf(step) + 1 };
}
