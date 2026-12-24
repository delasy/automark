"use client";

import { queryKeys } from "@huglead/shared/constants";
import type { TeamDto } from "@huglead/shared/dtos";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";
import { useSessionUser } from "./useSessionUser";
import type { TeamList } from "./useTeams";

export function useEnsureTeam() {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();
  const userId = useSessionUser()?.id ?? null;

  return useMutation<TeamDto>({
    mutationFn: async () => {
      const body = await unwrapJson(
        () => apiClient.api.teams.ensure.$post(),
        "Failed to prepare your account",
      );

      return body.data;
    },
    onSuccess: (team) => {
      if (userId === null) {
        return;
      }

      queryClient.setQueryData<TeamList>(queryKeys.teams(userId), (current) => ({
        lastTeamId: team.id,
        teams: [team, ...(current?.teams ?? []).filter((candidate) => candidate.id !== team.id)],
      }));

      void queryClient.invalidateQueries({ queryKey: queryKeys.teams(userId) });
    },
  });
}
