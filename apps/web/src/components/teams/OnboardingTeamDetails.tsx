"use client";

import type { TeamDto } from "@huglead/shared/dtos";
import { Button } from "@huglead/ui";
import { useOnboardingStepViewed } from "../../hooks/useOnboardingStepViewed";
import { useOnboardingTeamSuggestion } from "../../hooks/useOnboardingTeamSuggestion";
import { useTeamDetailsForm } from "../../hooks/useTeamDetailsForm";
import { CreateTeamFields } from "./CreateTeamFields";
import { OnboardingStepShell } from "./OnboardingStepShell";

interface OnboardingTeamDetailsProps {
  onSaved: (team: TeamDto) => void;
  team?: TeamDto;
}

export function OnboardingTeamDetails({ onSaved, team }: Readonly<OnboardingTeamDetailsProps>) {
  const suggestion = useOnboardingTeamSuggestion({ enabled: team === undefined });
  const controller = useTeamDetailsForm({
    onSaved,
    suggestion: team === undefined ? suggestion.data : undefined,
    team,
  });

  useOnboardingStepViewed("details", team?.id ?? null);

  return (
    <OnboardingStepShell
      description="Name your team and choose its URL. You can change both later in team settings."
      heading={team === undefined ? "Create your team" : "Team details"}
      width="details"
    >
      <form className="flex flex-col gap-4.5" onSubmit={controller.onSubmit}>
        <CreateTeamFields controller={controller} />

        <Button
          className="mt-1 w-full"
          disabled={controller.isBlocked}
          size="lg"
          softDisabled={controller.isInvalid}
          type="submit"
        >
          {controller.isPending ? "Saving…" : "Continue"}
        </Button>
      </form>
    </OnboardingStepShell>
  );
}
