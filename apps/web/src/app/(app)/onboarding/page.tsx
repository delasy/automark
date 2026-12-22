import { Suspense } from "react";
import { AppBootSkeleton } from "../../../components/layouts/AppBootSkeleton";
import { OnboardingFlow } from "../../../components/teams/OnboardingFlow";

export default function Onboarding() {
  return (
    <Suspense fallback={<AppBootSkeleton />}>
      <OnboardingFlow />
    </Suspense>
  );
}
