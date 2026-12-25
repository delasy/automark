"use client";

import { queryKeys } from "@huglead/shared/constants";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

interface RemoveMemberVars {
  organizationId: string;
  userId: string;
}

export function useRemoveMember() {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();

  return useMutation<void, Error, RemoveMemberVars>({
    mutationFn: async ({ organizationId, userId }) => {
      await unwrapJson(
        () =>
          apiClient.api.organizations[":organizationId"].members[":userId"].$delete({
            param: { organizationId, userId },
          }),
        "Failed to remove member",
      );
    },
    onSuccess: (_data, { organizationId }) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.organizationMembers(organizationId),
      });
    },
  });
}
