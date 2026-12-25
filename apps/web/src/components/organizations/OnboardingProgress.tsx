import { type OnboardingStep, onboardingSteps } from "@huglead/shared/constants";
import { Text } from "@huglead/ui";
import { onboardingProgress } from "../../lib/onboarding-progress";

interface OnboardingProgressProps {
  step: OnboardingStep;
}

export function OnboardingProgress({ step }: Readonly<OnboardingProgressProps>) {
  const progress = onboardingProgress(step, onboardingSteps);

  return progress === null ? null : (
    <Text className="mb-2 text-card/5 text-fg-muted tabular-nums">
      Step {progress.position} of {progress.count}
    </Text>
  );
}
