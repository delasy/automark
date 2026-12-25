import {
  OnboardingTargetingStep,
  type OnboardingTargetingStepProps,
} from "./OnboardingTargetingStep";
import { ExclusionsField } from "./targeting/ExclusionsField";

export function OnboardingExclusionsStep(props: Readonly<OnboardingTargetingStepProps>) {
  return (
    <OnboardingTargetingStep
      {...props}
      description="We skip posts and people that mention these companies or words."
      fields={["exclusions"]}
      heading="Who should we skip?"
      step="exclusions"
    >
      <ExclusionsField targeting={props.targeting} />
    </OnboardingTargetingStep>
  );
}
