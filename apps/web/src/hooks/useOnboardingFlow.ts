"use client";

import { authQueryParams, routes } from "@huglead/shared/constants";
import type { TeamDto } from "@huglead/shared/dtos";
import { safeReturnPath } from "@huglead/shared/utils";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect } from "react";
import { useEnsureTeam } from "./useEnsureTeam";
import { useLandingTeam, useTeams } from "./useTeams";

interface FailedOnboardingFlow {
  onRetry: () => void;
  status: "failed";
}

interface PendingOnboardingFlow {
  status: "pending";
}

interface ReadyOnboardingFlow {
  returnPath: string;
  status: "ready";
  team: TeamDto;
}

type OnboardingFlowState = FailedOnboardingFlow | PendingOnboardingFlow | ReadyOnboardingFlow;

export function useOnboardingFlow(): OnboardingFlowState {
  const searchParams = useSearchParams();
  const { data: teams } = useTeams();
  const { data: landingTeam, isError: teamsFailed, refetch: refetchTeams } = useLandingTeam();
  const { isError: ensureFailed, mutate: ensureTeam } = useEnsureTeam();
  const hasNoTeam = landingTeam === null;

  useEffect(() => {
    if (hasNoTeam) {
      ensureTeam();
    }
  }, [ensureTeam, hasNoTeam]);

  const onRetry = useCallback(() => {
    if (hasNoTeam) {
      ensureTeam();
    } else {
      void refetchTeams();
    }
  }, [ensureTeam, hasNoTeam, refetchTeams]);

  const requestedTeamId = searchParams.get("team");
  const team = teams?.find((candidate) => candidate.id === requestedTeamId) ?? landingTeam;

  if (team !== null && team !== undefined) {
    const returnPath = safeReturnPath(searchParams.get(authQueryParams.RETURN_PATH));

    return { returnPath: returnPath ?? routes.connect, status: "ready", team };
  }

  return ensureFailed || teamsFailed ? { onRetry, status: "failed" } : { status: "pending" };
}
