import { Suspense } from "react";
import { OnboardingBootSkeleton } from "../../../components/teams/OnboardingBootSkeleton";
import { OnboardingFlow } from "../../../components/teams/OnboardingFlow";

export default function Onboarding() {
  return (
    <Suspense fallback={<OnboardingBootSkeleton />}>
      <OnboardingFlow />
    </Suspense>
  );
}
