"use client";

import { queryKeys } from "@automark/shared/constants";
import type { TeamDto } from "@automark/shared/dtos";
import type { CreateTeamBody } from "@automark/shared/validators";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";
import { useSession } from "./useSession";
import type { TeamList } from "./useTeams";

export function useCreateTeam() {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();
  const session = useSession();
  const userId = session.data?.user.id ?? null;

  return useMutation<TeamDto, Error, CreateTeamBody>({
    mutationFn: async ({ name, slug }) => {
      const body = await unwrapJson(
        () => apiClient.api.teams.$post({ json: { name, slug } }),
        "Failed to create team",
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
