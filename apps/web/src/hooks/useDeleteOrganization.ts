"use client";

import { useMutation } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

export function useDeleteOrganization() {
  const apiClient = useApiClient();

  return useMutation<void, Error, { organizationId: string }>({
    mutationFn: async ({ organizationId }) => {
      await unwrapJson(
        () => apiClient.api.organizations[":organizationId"].$delete({ param: { organizationId } }),
        "Failed to delete organization",
      );
    },
  });
}
