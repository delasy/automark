"use client";

import type { TeamDto } from "@huglead/shared/dtos";
import { redirect } from "next/navigation";
import { lazy, Suspense, useCallback, useRef } from "react";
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
  onRetryLoad: () => void;
  returnPath: string | null;
  team: TeamDto;
}

function OnboardingCheckout({ onRetryLoad, returnPath, team }: Readonly<OnboardingCheckoutProps>) {
  const { isPending: activationPending } = useTeamPlanActivationPending(team.id);
  const finishingActivation = activationPending && team.accessState === "normal";

  if (!team.onboardingRequired && !finishingActivation) {
    redirect(landingRoute(team, returnPath));
  }

  return (
    <Suspense fallback={<OnboardingSetupSkeleton />}>
      <OnboardingSetup key={team.id} onRetryLoad={onRetryLoad} team={team} />
    </Suspense>
  );
}

interface OnboardingContentProps {
  onRetryLoad: () => void;
}

function OnboardingContent({ onRetryLoad }: Readonly<OnboardingContentProps>) {
  const flow = useOnboardingFlow();

  switch (flow.status) {
    case "failed":
      return (
        <OnboardingErrorStep
          description="Nothing has been charged. Check your connection and try again."
          heading="We couldn't prepare your account"
          onRetry={() => {
            onRetryLoad();
            flow.onRetry();
          }}
        />
      );
    case "pending":
      return <OnboardingSetupSkeleton />;
    case "ready":
      return (
        <OnboardingCheckout
          onRetryLoad={onRetryLoad}
          returnPath={flow.returnPath}
          team={flow.team}
        />
      );
  }
}

export function OnboardingFlow() {
  const contentRef = useRef<HTMLDivElement>(null);

  const handleRetryLoad = useCallback(() => {
    contentRef.current?.focus();
  }, []);

  return (
    <div className="flex min-h-dvh shrink-0 flex-col">
      <OnboardingTopBar />

      <div className="flex flex-1 flex-col outline-none" ref={contentRef} tabIndex={-1}>
        <OnboardingContent onRetryLoad={handleRetryLoad} />
      </div>
    </div>
  );
}
