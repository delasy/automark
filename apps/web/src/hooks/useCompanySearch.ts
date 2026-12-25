"use client";

import { queryKeys } from "@huglead/shared/constants";
import { unwrapJson } from "../lib/api-response";
import {
  companySearchQuery,
  type CompanySearchResult,
  type CompanySearchState,
} from "../lib/company-search";
import { useApiClient } from "../providers/ApiClientProvider";
import { useDebouncedValue } from "./useDebouncedValue";
import { useLookupOnce } from "./useLookupOnce";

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

  const search = useLookupOnce<CompanySearchResult>({
    lookUp:
      query === null
        ? null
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
  });

  if (wanted === null) {
    return { status: "idle" };
  }

  return query === null ? { status: "searching" } : search;
}
