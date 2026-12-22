"use client";

import { queryKeys } from "@automark/shared/constants";
import type { TeamDto } from "@automark/shared/dtos";
import type { UpdateTeamBody } from "@automark/shared/validators";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";
import { useSession } from "./useSession";
import { updateCachedTeamList } from "./useTeams";

interface UpdateTeamVars {
  teamId: string;
  update: UpdateTeamBody;
}

export function useUpdateTeam() {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();
  const session = useSession();
  const userId = session.data?.user.id ?? null;

  return useMutation<TeamDto, Error, UpdateTeamVars>({
    mutationFn: async ({ teamId, update }) => {
      const body = await unwrapJson(
        () => apiClient.api.teams[":teamId"].$patch({ param: { teamId }, json: update }),
        "Failed to update team",
      );

      return body.data;
    },
    onSuccess: (team) => {
      if (userId === null) {
        return;
      }

      updateCachedTeamList(queryClient, userId, (list) => ({
        ...list,
        teams: list.teams.map((candidate) => (candidate.id === team.id ? team : candidate)),
      }));

      void queryClient.invalidateQueries({ queryKey: queryKeys.teams(userId) });
    },
  });
}
