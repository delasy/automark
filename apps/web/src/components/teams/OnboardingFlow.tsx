"use client";

import { routes } from "@huglead/shared/constants";
import type { TeamDto } from "@huglead/shared/dtos";
import { redirect, useRouter } from "next/navigation";
import { lazy, Suspense, useCallback } from "react";
import { useOnboardingFlow } from "../../hooks/useOnboardingFlow";
import { toSetupStep, type OnboardingSetupStep } from "../../lib/onboarding-setup";
import { AppBootSkeleton } from "../layouts/AppBootSkeleton";
import { OnboardingSetupSkeleton } from "./OnboardingSetupSkeleton";
import { OnboardingTeamDetails } from "./OnboardingTeamDetails";
import { OnboardingTopBar } from "./OnboardingTopBar";

const OnboardingSetup = lazy(() =>
  import("./OnboardingSetup").then((module) => ({ default: module.OnboardingSetup })),
);

export function OnboardingFlow() {
  const router = useRouter();
  const flow = useOnboardingFlow();
  const { selectedTeam } = flow;

  const handleSaved = useCallback(
    (team: TeamDto) => {
      router.replace(routes.onboardingTeam(team.id, "plan"));
    },
    [router],
  );

  const handleBackToDetails = useCallback(() => {
    if (selectedTeam !== undefined) {
      router.replace(routes.onboardingTeam(selectedTeam.id, "details"));
    }
  }, [router, selectedTeam]);

  const handleStepChange = useCallback(
    (next: OnboardingSetupStep) => {
      if (selectedTeam !== undefined) {
        router.replace(routes.onboardingTeam(selectedTeam.id, next));
      }
    },
    [router, selectedTeam],
  );

  if (flow.status === "pending") {
    return <AppBootSkeleton />;
  }

  if (flow.status === "redirect") {
    redirect(flow.to);
  }

  return (
    <div className="flex min-h-dvh shrink-0 flex-col">
      <OnboardingTopBar activeTeamId={selectedTeam?.id ?? null} returnTeamId={flow.returnTeamId} />

      <div className="flex flex-1 flex-col">
        {selectedTeam === undefined || flow.step === "details" ? (
          <OnboardingTeamDetails onSaved={handleSaved} team={selectedTeam} />
        ) : (
          <Suspense fallback={<OnboardingSetupSkeleton step={toSetupStep(flow.step)} />}>
            <OnboardingSetup
              onBackToDetails={handleBackToDetails}
              onStepChange={handleStepChange}
              requestedStep={toSetupStep(flow.step)}
              team={selectedTeam}
            />
          </Suspense>
        )}
      </div>
    </div>
  );
}
