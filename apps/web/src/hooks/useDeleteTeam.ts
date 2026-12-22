"use client";

import { useMutation } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

export function useDeleteTeam() {
  const apiClient = useApiClient();

  return useMutation<void, Error, { teamId: string }>({
    mutationFn: async ({ teamId }) => {
      await unwrapJson(
        () => apiClient.api.teams[":teamId"].$delete({ param: { teamId } }),
        "Failed to delete team",
      );
    },
  });
}
