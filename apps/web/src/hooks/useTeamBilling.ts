"use client";

import { queryKeys } from "@automark/shared/constants";
import type { BillingDto } from "@automark/shared/dtos";
import { useQuery } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

export function useTeamBilling(teamId: string, options?: { enabled?: boolean }) {
  const apiClient = useApiClient();

  return useQuery<BillingDto>({
    queryKey: queryKeys.billing(teamId),
    queryFn: async () => {
      const body = await unwrapJson(
        () => apiClient.api.teams[":teamId"].billing.$get({ param: { teamId } }),
        "Failed to load billing",
      );

      return body.data;
    },
    enabled: options?.enabled,
  });
}
