"use client";

import { routes } from "@automark/shared/constants";
import type { TeamDto } from "@automark/shared/dtos";
import { redirect } from "next/navigation";
import { OnboardingStepLoader } from "./OnboardingStepLoader";
import { OnboardingStepShell } from "./OnboardingStepShell";

interface OnboardingActivatedStepProps {
  activationPending: boolean;
  team: TeamDto;
}

export function OnboardingActivatedStep({
  activationPending,
  team,
}: Readonly<OnboardingActivatedStepProps>) {
  if (!activationPending && !team.onboardingRequired) {
    redirect(routes.teamHome(team.slug));
  }

  return (
    <OnboardingStepShell description="Your subscription is live." heading="Your team is ready">
      <OnboardingStepLoader label="Opening your team…" />
    </OnboardingStepShell>
  );
}
