import {
  OnboardingTargetingStep,
  type OnboardingTargetingStepProps,
} from "./OnboardingTargetingStep";
import { TargetTitlesField } from "./targeting/TargetTitlesField";

export function OnboardingTitlesStep(props: Readonly<OnboardingTargetingStepProps>) {
  return (
    <OnboardingTargetingStep
      {...props}
      description="Similar titles count too, so a few are enough."
      fields={["targetTitles"]}
      heading="Who buys from you?"
      step="titles"
    >
      <TargetTitlesField targeting={props.targeting} />
    </OnboardingTargetingStep>
  );
}
