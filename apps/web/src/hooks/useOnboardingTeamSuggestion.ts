"use client";

import { queryKeys, time } from "@automark/shared/constants";
import type { TeamSuggestionDto } from "@automark/shared/dtos";
import { useQuery } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

interface UseOnboardingTeamSuggestionOptions {
  enabled: boolean;
}

export function useOnboardingTeamSuggestion({ enabled }: UseOnboardingTeamSuggestionOptions) {
  const apiClient = useApiClient();

  return useQuery<TeamSuggestionDto>({
    enabled,
    queryFn: async () => {
      const body = await unwrapJson(
        () => apiClient.api.onboarding["team-suggestion"].$get(),
        "Failed to suggest a team name",
      );

      return body.data;
    },
    queryKey: queryKeys.onboardingTeamSuggestion(),
    retry: false,
    staleTime: time.FIVE_MINUTES,
  });
}
