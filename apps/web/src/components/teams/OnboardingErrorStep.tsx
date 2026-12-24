import { Button } from "@huglead/ui";
import { OnboardingStepShell } from "./OnboardingStepShell";

interface OnboardingErrorStepProps {
  description: string;
  heading: string;
  onRetry: () => void;
}

export function OnboardingErrorStep({
  description,
  heading,
  onRetry,
}: Readonly<OnboardingErrorStepProps>) {
  return (
    <OnboardingStepShell description={description} heading={heading} narrow>
      <Button className="w-full" onClick={onRetry} size="lg">
        Try again
      </Button>
    </OnboardingStepShell>
  );
}
