"use client";

import { routes } from "@automark/shared/constants";
import type { TeamDto } from "@automark/shared/dtos";
import { useSearchParams } from "next/navigation";
import { readOnboardingReturnTeam } from "../lib/onboarding-return-team";
import { parseOnboardingFlowStep, type OnboardingFlowStep } from "../lib/onboarding-setup";
import { useTeams } from "./useTeams";

interface PendingOnboardingFlow {
  selectedTeam: undefined;
  status: "pending";
}

interface RedirectOnboardingFlow {
  selectedTeam: undefined;
  status: "redirect";
  to: string;
}

interface ResolvedOnboardingFlow {
  returnTeamId?: string;
  selectedTeam: TeamDto | undefined;
  status: "resolved";
  step: OnboardingFlowStep | null;
}

type OnboardingFlowState = PendingOnboardingFlow | RedirectOnboardingFlow | ResolvedOnboardingFlow;

interface OnboardingRedirectInput {
  creatingNewTeam: boolean;
  requestedTeam: TeamDto | undefined;
  requestedTeamId: string | null;
  selectedTeam: TeamDto | undefined;
  teams: readonly TeamDto[];
}

const PENDING_FLOW: PendingOnboardingFlow = { selectedTeam: undefined, status: "pending" };

function resolveOnboardingRedirect({
  creatingNewTeam,
  requestedTeam,
  requestedTeamId,
  selectedTeam,
  teams,
}: OnboardingRedirectInput): string | null {
  if (requestedTeamId !== null && requestedTeam === undefined) {
    return routes.onboardingNewTeam;
  }

  if (!creatingNewTeam && requestedTeamId === null && selectedTeam === undefined) {
    const [activeTeam] = teams;

    return activeTeam === undefined ? null : routes.teamHome(activeTeam.slug);
  }

  return null;
}

export function useOnboardingFlow(): OnboardingFlowState {
  const searchParams = useSearchParams();
  const { data: teams } = useTeams();
  const requestedTeamId = searchParams.get("team");
  const creatingNewTeam = searchParams.get("new") === "1";

  const requestedTeam = teams?.find((team) => team.id === requestedTeamId);
  const resumableTeam = teams?.find((team) => team.onboardingRequired);
  const selectedTeam = requestedTeam ?? (creatingNewTeam ? undefined : resumableTeam);

  if (teams === undefined) {
    return PENDING_FLOW;
  }

  const redirectTo = resolveOnboardingRedirect({
    creatingNewTeam,
    requestedTeam,
    requestedTeamId,
    selectedTeam,
    teams,
  });

  if (redirectTo !== null) {
    return { selectedTeam: undefined, status: "redirect", to: redirectTo };
  }

  return {
    returnTeamId: readOnboardingReturnTeam(),
    selectedTeam,
    status: "resolved",
    step: parseOnboardingFlowStep(searchParams.get("step")),
  };
}
