import { ActivationDelayedNote } from "./billing/plan/ActivationDelayedNote";
import { OnboardingStepLoader } from "./OnboardingStepLoader";
import { OnboardingStepShell } from "./OnboardingStepShell";

interface OnboardingConfirmingStepProps {
  timedOut: boolean;
}

export function OnboardingConfirmingStep({ timedOut }: Readonly<OnboardingConfirmingStepProps>) {
  return (
    <OnboardingStepShell
      description={
        timedOut ? <ActivationDelayedNote /> : "This takes a moment. You don't need to do anything."
      }
      heading="Confirming your payment…"
      narrow
    >
      <OnboardingStepLoader label={timedOut ? "Still checking…" : "Checking…"} />
    </OnboardingStepShell>
  );
}
