import { Text } from "@automark/ui";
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
    >
      {retry === undefined ? (
        <Text className="text-fg-muted">Refresh the page to try again.</Text>
      ) : (
        <LoadErrorRetry message={retry.message} onRetry={retry.onRetry} retrying={retry.retrying} />
      )}
    </OnboardingStepShell>
  );
}
