import { LoadErrorRetry } from "../LoadErrorRetry";
import { OnboardingStepShell } from "./OnboardingStepShell";

interface OnboardingSetupLoadErrorProps {
  heading: string;
  onRetry: () => void;
}

export function OnboardingSetupLoadError({
  heading,
  onRetry,
}: Readonly<OnboardingSetupLoadErrorProps>) {
  return (
    <OnboardingStepShell
      description="Your team is saved and nothing has been charged."
      heading={heading}
      width="details"
    >
      <LoadErrorRetry message="Try again, or refresh the page." onRetry={onRetry} />
    </OnboardingStepShell>
  );
}
