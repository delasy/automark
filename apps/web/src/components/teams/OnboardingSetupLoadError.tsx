import { Text } from "@huglead/ui";
import { LoadErrorRetry } from "../LoadErrorRetry";
import { OnboardingStepShell } from "./OnboardingStepShell";

interface OnboardingSetupRetry {
  message: string;
  onRetry: () => void;
  retrying: boolean;
}

interface OnboardingSetupLoadErrorProps {
  heading: string;
  retry?: OnboardingSetupRetry;
}

export function OnboardingSetupLoadError({
  heading,
  retry,
}: Readonly<OnboardingSetupLoadErrorProps>) {
  return (
    <OnboardingStepShell
      description="Your team is saved and nothing has been charged."
      heading={heading}
      width="details"
    >
      {retry === undefined ? (
        <Text className="text-center text-card/5.5 text-fg-soft">
          Refresh the page to try again.
        </Text>
      ) : (
        <LoadErrorRetry message={retry.message} onRetry={retry.onRetry} retrying={retry.retrying} />
      )}
    </OnboardingStepShell>
  );
}
