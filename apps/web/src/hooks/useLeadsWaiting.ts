"use client";

import { queryKeys } from "@huglead/shared/constants";
import { useQuery } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

export function useLeadsWaiting(organizationId: string) {
  const apiClient = useApiClient();

  return useQuery<number>({
    queryKey: queryKeys.leadsWaiting(organizationId),
    queryFn: async () => {
      const body = await unwrapJson(
        () =>
          apiClient.api.organizations[":organizationId"].leads.count.$get({
            param: { organizationId },
          }),
        "Failed to count leads",
      );

      return body.data.count;
    },
  });
}
