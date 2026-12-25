import {
  OnboardingTargetingStep,
  type OnboardingTargetingStepProps,
} from "./OnboardingTargetingStep";
import { SignalsField } from "./targeting/SignalsField";

export function OnboardingSignalsStep(props: Readonly<OnboardingTargetingStepProps>) {
  return (
    <OnboardingTargetingStep
      {...props}
      alwaysSaved={["trackedEvents"]}
      description="We always look for posts from people who need what you sell. Add buying moments to that."
      fields={["trackedEvents"]}
      heading="What should we watch for?"
      step="signals"
    >
      <SignalsField targeting={props.targeting} />
    </OnboardingTargetingStep>
  );
}
