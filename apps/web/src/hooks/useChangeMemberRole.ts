"use client";

import { queryKeys } from "@automark/shared/constants";
import type { ChangeMemberRoleBody } from "@automark/shared/validators";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

interface ChangeMemberRoleVars {
  body: ChangeMemberRoleBody;
  teamId: string;
  userId: string;
}

export function useChangeMemberRole() {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();

  return useMutation<void, Error, ChangeMemberRoleVars>({
    mutationFn: async ({ body, teamId, userId }) => {
      await unwrapJson(
        () =>
          apiClient.api.teams[":teamId"].members[":userId"].$patch({
            param: { teamId, userId },
            json: body,
          }),
        "Failed to update member role",
      );
    },
    onSuccess: (_data, { teamId }) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.teamMembers(teamId) });
    },
  });
}
