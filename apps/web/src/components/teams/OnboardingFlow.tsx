"use client";

import type { TeamDto } from "@huglead/shared/dtos";
import { redirect } from "next/navigation";
import { lazy, Suspense } from "react";
import { useOnboardingFlow } from "../../hooks/useOnboardingFlow";
import { useTeamPlanActivationPending } from "../../hooks/useTeamPlanActivationPending";
import { landingRoute } from "../../lib/landing-route";
import { OnboardingErrorStep } from "./OnboardingErrorStep";
import { OnboardingSetupSkeleton } from "./OnboardingSetupSkeleton";
import { OnboardingTopBar } from "./OnboardingTopBar";

const OnboardingSetup = lazy(() =>
  import("./OnboardingSetup").then((module) => ({ default: module.OnboardingSetup })),
);

interface OnboardingCheckoutProps {
  returnPath: string;
  team: TeamDto;
}

function OnboardingCheckout({ returnPath, team }: Readonly<OnboardingCheckoutProps>) {
  const { isPending: activationPending } = useTeamPlanActivationPending(team.id);
  const finishingActivation = activationPending && team.accessState === "normal";

  if (!team.onboardingRequired && !finishingActivation) {
    redirect(landingRoute(team, returnPath));
  }

  return (
    <Suspense fallback={<OnboardingSetupSkeleton />}>
      <OnboardingSetup key={team.id} team={team} />
    </Suspense>
  );
}

function OnboardingContent() {
  const flow = useOnboardingFlow();

  switch (flow.status) {
    case "failed":
      return (
        <OnboardingErrorStep
          description="Nothing has been charged. Check your connection and try again."
          heading="We couldn't prepare your account"
          onRetry={flow.onRetry}
        />
      );
    case "pending":
      return <OnboardingSetupSkeleton />;
    case "ready":
      return <OnboardingCheckout returnPath={flow.returnPath} team={flow.team} />;
  }
}

export function OnboardingFlow() {
  return (
    <div className="flex h-full flex-col">
      <OnboardingTopBar />

      <div className="min-h-0 flex-1 overflow-y-auto">
        <OnboardingContent />
      </div>
    </div>
  );
}
