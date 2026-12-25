"use client";

import { useMutation } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

export function useLeaveOrganization() {
  const apiClient = useApiClient();

  return useMutation<void, Error, { organizationId: string }>({
    mutationFn: async ({ organizationId }) => {
      await unwrapJson(
        () =>
          apiClient.api.organizations[":organizationId"].leave.$post({ param: { organizationId } }),
        "Failed to leave organization",
      );
    },
  });
}
