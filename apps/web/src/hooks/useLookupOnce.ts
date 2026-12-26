"use client";

import { skipToken, useQuery, type QueryKey } from "@tanstack/react-query";
import { lookupState, type LookupRefusal, type Unanswered } from "../lib/company-search";

interface UseLookupOnceOptions<Found> {
  lookUp: (() => Promise<Found | LookupRefusal>) | null;
  queryKey: QueryKey;
}

export function useLookupOnce<Found extends { status: "found" }>({
  lookUp,
  queryKey,
}: UseLookupOnceOptions<Found>): Found | Unanswered {
  const { data, fetchStatus, isError } = useQuery<Found | LookupRefusal>({
    enabled: ({ state }) => state.status !== "error",
    gcTime: Infinity,
    queryFn: lookUp ?? skipToken,
    queryKey,
    retry: false,
    staleTime: "static",
  });

  return lookupState<Found>({ data, fetchStatus, isError });
}
