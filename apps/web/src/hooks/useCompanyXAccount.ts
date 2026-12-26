"use client";

import { queryKeys } from "@huglead/shared/constants";
import { unwrapJson } from "../lib/api-response";
import type { XAccountResult, XAccountSearchState } from "../lib/company-search";
import { xAccountQuery, type Competitor } from "../lib/competitors";
import { useApiClient } from "../providers/ApiClientProvider";
import { useLookupOnce } from "./useLookupOnce";

interface UseCompanyXAccountOptions {
  competitor: Competitor;
  isActive: boolean;
  organizationId: string;
}

export function useCompanyXAccount({
  competitor,
  isActive,
  organizationId,
}: UseCompanyXAccountOptions): XAccountSearchState {
  const apiClient = useApiClient();
  const query = xAccountQuery(competitor);
  const search = useLookupOnce<XAccountResult>({
    lookUp: isActive
      ? async () => {
          const body = await unwrapJson(
            () =>
              apiClient.api.organizations[":organizationId"].companies["x-account"].$get({
                param: { organizationId },
                query,
              }),
            "Failed to look for the X account",
          );

          return body.data;
        }
      : null,
    queryKey: queryKeys.companyXAccount(organizationId, query),
  });

  return isActive ? search : { status: "idle" };
}
