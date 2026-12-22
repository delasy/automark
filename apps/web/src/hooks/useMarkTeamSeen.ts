"use client";

import { queryKeys } from "@automark/shared/constants";
import type { TeamDto } from "@automark/shared/dtos";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";
import { useSession } from "./useSession";
import { cachedTeams, updateCachedTeamList } from "./useTeams";

export function useMarkTeamSeen() {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();
  const session = useSession();
  const userId = session.data?.user.id ?? null;

  return useMutation<void, Error, { teamId: string }>({
    mutationFn: async ({ teamId }) => {
      await unwrapJson(
        () => apiClient.api.teams[":teamId"].seen.$post({ param: { teamId } }),
        "Failed to record active team",
      );
    },
    onMutate: ({ teamId }) => {
      if (userId === null) {
        return;
      }

      const team = cachedTeams(queryClient, userId)?.find((candidate) => candidate.id === teamId);

      if (team !== undefined) {
        updateCachedTeamList(queryClient, userId, (list) => ({ ...list, lastTeamId: team.id }));
        queryClient.setQueryData<TeamDto | null>(queryKeys.teamLast(userId), team);
      }
    },
    onError: () => {
      if (userId !== null) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.teams(userId) });
      }
    },
  });
}
