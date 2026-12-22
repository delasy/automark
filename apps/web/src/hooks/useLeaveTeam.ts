"use client";

import { useMutation } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

export function useLeaveTeam() {
  const apiClient = useApiClient();

  return useMutation<void, Error, { teamId: string }>({
    mutationFn: async ({ teamId }) => {
      await unwrapJson(
        () => apiClient.api.teams[":teamId"].leave.$post({ param: { teamId } }),
        "Failed to leave team",
      );
    },
  });
}
