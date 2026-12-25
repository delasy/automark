"use client";

import { queryKeys } from "@huglead/shared/constants";
import type { CompanySearchDto } from "@huglead/shared/dtos";
import { skipToken, useQuery } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { companySearchQuery, type CompanySearchState } from "../lib/company-search";
import { useApiClient } from "../providers/ApiClientProvider";
import { useDebouncedValue } from "./useDebouncedValue";

const DEBOUNCE_MS = 400;

interface UseCompanySearchOptions {
  isActive: boolean;
  organizationId: string;
  text: string;
}

export function useCompanySearch({
  isActive,
  organizationId,
  text,
}: UseCompanySearchOptions): CompanySearchState {
  const apiClient = useApiClient();
  const wanted = isActive ? companySearchQuery(text) : null;
  const settled = useDebouncedValue(wanted, DEBOUNCE_MS);
  const query = settled === wanted ? wanted : null;

  const {
    data: answer,
    fetchStatus,
    isError,
  } = useQuery<CompanySearchDto>({
    enabled: ({ state }) => state.status !== "error",
    gcTime: Infinity,
    queryFn:
      query === null
        ? skipToken
        : async () => {
            const body = await unwrapJson(
              () =>
                apiClient.api.organizations[":organizationId"].companies.$get({
                  param: { organizationId },
                  query: { query },
                }),
              "Failed to search companies",
            );

            return body.data;
          },
    queryKey: queryKeys.companySearch(organizationId, query ?? ""),
    retry: false,
    staleTime: "static",
  });

  if (wanted === null) {
    return { status: "idle" };
  }

  if (query === null) {
    return { status: "searching" };
  }

  if (isError) {
    return { reason: "failed", status: "stopped" };
  }

  if (answer === undefined) {
    return fetchStatus === "paused"
      ? { reason: "offline", status: "stopped" }
      : { status: "searching" };
  }

  return answer.status === "found" ? answer : { reason: answer.reason, status: "stopped" };
}
