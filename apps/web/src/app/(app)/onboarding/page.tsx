import { Suspense } from "react";
import { OnboardingBootSkeleton } from "../../../components/organizations/OnboardingBootSkeleton";
import { OnboardingFlow } from "../../../components/organizations/OnboardingFlow";

export default function Onboarding() {
  return (
    <Suspense fallback={<OnboardingBootSkeleton />}>
      <OnboardingFlow />
    </Suspense>
  );
}
