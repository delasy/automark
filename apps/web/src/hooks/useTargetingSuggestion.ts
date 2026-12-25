"use client";

import { useMutation } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { toTargetingSuggestion, type TargetingSuggestion } from "../lib/targeting-suggestion";
import { useApiClient } from "../providers/ApiClientProvider";

export function useTargetingSuggestion(organizationId: string) {
  const apiClient = useApiClient();

  return useMutation<TargetingSuggestion>({
    mutationFn: async () => {
      const body = await unwrapJson(
        () =>
          apiClient.api.organizations[":organizationId"].product["targeting-draft"].$post({
            param: { organizationId },
          }),
        "Failed to suggest who to look for",
      );

      return toTargetingSuggestion(body.data);
    },
  });
}
