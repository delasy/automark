"use client";

import { queryKeys } from "@huglead/shared/constants";
import type { LeadDetailsDto } from "@huglead/shared/dtos";
import { useQuery } from "@tanstack/react-query";
import { isMissing, unwrapJson } from "../lib/api-response";
import { WORKING_REFRESH_MS } from "../lib/leads-view";
import { useApiClient } from "../providers/ApiClientProvider";

const MAX_RETRIES = 3;

export function useLead(organizationId: string, leadId: string) {
  const apiClient = useApiClient();

  return useQuery<LeadDetailsDto>({
    queryKey: queryKeys.lead(organizationId, leadId),
    queryFn: async () => {
      const body = await unwrapJson(
        () =>
          apiClient.api.organizations[":organizationId"].leads[":leadId"].$get({
            param: { leadId, organizationId },
          }),
        "Failed to load lead",
      );

      return body.data;
    },
    refetchInterval: ({ state: { data, error } }) =>
      data?.status === "new" && !isMissing(error) ? WORKING_REFRESH_MS : false,
    retry: (failureCount, error) => !isMissing(error) && failureCount < MAX_RETRIES,
    staleTime: 0,
  });
}
