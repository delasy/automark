import { Text } from "@huglead/ui";
import type { OnboardingProgressState } from "../../lib/onboarding-progress";

interface OnboardingProgressProps {
  progress: OnboardingProgressState;
}

export function OnboardingProgress({ progress }: Readonly<OnboardingProgressProps>) {
  return (
    <Text className="mb-2 text-card/5 text-fg-soft tabular-nums">
      Step {progress.position} of {progress.count}
    </Text>
  );
}
