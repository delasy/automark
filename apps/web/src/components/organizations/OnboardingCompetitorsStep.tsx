import {
  OnboardingTargetingStep,
  type OnboardingTargetingStepProps,
} from "./OnboardingTargetingStep";
import { CompetitorsField } from "./targeting/CompetitorsField";

export function OnboardingCompetitorsStep(props: Readonly<OnboardingTargetingStepProps>) {
  const { organizationId, product, targeting } = props;

  return (
    <OnboardingTargetingStep
      {...props}
      description="We watch who engages with them on LinkedIn and X."
      fields={["competitors"]}
      heading="Who are your competitors?"
      step="competitors"
    >
      <CompetitorsField organizationId={organizationId} product={product} targeting={targeting} />
    </OnboardingTargetingStep>
  );
}
