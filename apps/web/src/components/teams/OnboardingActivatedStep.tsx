"use client";

import { routes } from "@huglead/shared/constants";
import type { TeamDto } from "@huglead/shared/dtos";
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
    <OnboardingStepShell
      description="Your subscription is live."
      heading="Your team is ready"
      width="activating"
    >
      <OnboardingStepLoader label="Opening your team…" />
    </OnboardingStepShell>
  );
}
