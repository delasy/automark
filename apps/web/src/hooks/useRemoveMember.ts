"use client";

import { queryKeys } from "@automark/shared/constants";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

interface RemoveMemberVars {
  teamId: string;
  userId: string;
}

export function useRemoveMember() {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();

  return useMutation<void, Error, RemoveMemberVars>({
    mutationFn: async ({ teamId, userId }) => {
      await unwrapJson(
        () =>
          apiClient.api.teams[":teamId"].members[":userId"].$delete({
            param: { teamId, userId },
          }),
        "Failed to remove member",
      );
    },
    onSuccess: (_data, { teamId }) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.teamMembers(teamId) });
    },
  });
}
