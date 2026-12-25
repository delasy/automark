"use client";

import { queryKeys, time } from "@huglead/shared/constants";
import type { LeadListDto } from "@huglead/shared/dtos";
import { useQuery } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { isFindingLeads, type LeadsView } from "../lib/leads-view";
import { useApiClient } from "../providers/ApiClientProvider";

const WORKING_REFRESH_MS = time.ONE_SECOND * 15;

export function useLeads(
  organizationId: string,
  { page, status }: Pick<LeadsView, "page" | "status">,
) {
  const apiClient = useApiClient();

  return useQuery<LeadListDto>({
    queryKey: queryKeys.leadList(organizationId, status, page),
    queryFn: async () => {
      const body = await unwrapJson(
        () =>
          apiClient.api.organizations[":organizationId"].leads.$get({
            param: { organizationId },
            query: { page: String(page), ...(status !== null && { status }) },
          }),
        "Failed to load leads",
      );

      return body.data;
    },
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[1] === organizationId ? previous : undefined,
    refetchInterval: ({ state: { data } }) =>
      data !== undefined && isFindingLeads(data) ? WORKING_REFRESH_MS : false,
  });
}
