import {
  OnboardingTargetingStep,
  type OnboardingTargetingStepProps,
} from "./OnboardingTargetingStep";
import { KeywordsField } from "./targeting/KeywordsField";

export function OnboardingKeywordsStep(props: Readonly<OnboardingTargetingStepProps>) {
  const { ideas, product, targeting } = props;
  const { clear, values } = targeting;

  return (
    <OnboardingTargetingStep
      {...props}
      description="We search Reddit, X and LinkedIn for these, from the top, as long as there is room."
      fields={["keywords"]}
      heading="What do your buyers talk about?"
      skip={
        values.keywords.length === 0
          ? undefined
          : { label: "Continue without keywords", save: () => clear("keywords") }
      }
      step="keywords"
    >
      <KeywordsField ideas={ideas} product={product} targeting={targeting} />
    </OnboardingTargetingStep>
  );
}
