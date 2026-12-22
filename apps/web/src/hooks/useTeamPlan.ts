"use client";

import { queryKeys, time } from "@automark/shared/constants";
import type { TeamPlanDto } from "@automark/shared/dtos";
import { useQuery } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";
import { ACTIVATION_POLL_MAX_MS, type ActivationPollPace } from "./useTeamPlanActivationPending";

interface UseTeamPlanOptions {
  activationPollPace?: ActivationPollPace | null;
}

const ACTIVATION_POLL_BASE_MS = 1_500;
const ACTIVATION_SLOW_POLL_MS = 30 * time.ONE_SECOND;

function getActivationPollInterval(dataUpdateCount: number): number {
  const exponent = Math.min(Math.max(dataUpdateCount - 1, 0), 3);
  return Math.min(ACTIVATION_POLL_BASE_MS * 2 ** exponent, ACTIVATION_POLL_MAX_MS);
}

export function hasLiveSubscription(plan: TeamPlanDto): boolean {
  return plan.status !== null && plan.status !== "canceled";
}

function awaitsActivation(plan: TeamPlanDto | undefined): boolean {
  return plan !== undefined && (plan.accessState === "restricted" || !hasLiveSubscription(plan));
}

export function useTeamPlan(teamId: string, options?: UseTeamPlanOptions) {
  const apiClient = useApiClient();
  const pace = options?.activationPollPace ?? null;

  return useQuery<TeamPlanDto>({
    queryKey: queryKeys.teamPlan(teamId),
    queryFn: async () => {
      const body = await unwrapJson(
        () => apiClient.api.teams[":teamId"].subscription.$get({ param: { teamId } }),
        "Failed to load plan",
      );

      return body.data;
    },
    refetchInterval: (query) => {
      if (pace === null || !awaitsActivation(query.state.data)) {
        return false;
      }

      return pace === "slow"
        ? ACTIVATION_SLOW_POLL_MS
        : getActivationPollInterval(query.state.dataUpdateCount);
    },
  });
}
