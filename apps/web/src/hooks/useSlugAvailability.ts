"use client";

import { queryKeys } from "@automark/shared/constants";
import { teamSlugSchema } from "@automark/shared/validators";
import { useQuery } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";
import { useDebouncedValue } from "./useDebouncedValue";

const DEBOUNCE_MS = 400;

export type SlugStatus =
  | { state: "idle" }
  | { state: "invalid" }
  | { state: "checking" }
  | { state: "available" }
  | { state: "unavailable" };

export function normalizeSlug(slug: string): string {
  return slug.trim().toLowerCase();
}

export function isSlugRejected(status: SlugStatus): boolean {
  return status.state === "invalid" || status.state === "unavailable";
}

interface UseSlugAvailabilityOptions {
  enabled?: boolean;
  excludeTeamId?: string;
  slug: string;
}

export function useSlugAvailability({
  enabled = true,
  excludeTeamId,
  slug,
}: UseSlugAvailabilityOptions): SlugStatus {
  const apiClient = useApiClient();
  const debouncedSlug = useDebouncedValue(slug, DEBOUNCE_MS);

  const trimmed = normalizeSlug(debouncedSlug);
  const settled = normalizeSlug(slug) === trimmed;
  const isEmpty = trimmed.length === 0;
  const isValidFormat = teamSlugSchema.safeParse(trimmed).success;
  const shouldQuery = enabled && settled && !isEmpty && isValidFormat;

  const query = useQuery({
    queryKey: queryKeys.teamSlugAvailable(trimmed, excludeTeamId ?? null),
    enabled: shouldQuery,
    staleTime: DEBOUNCE_MS,
    queryFn: async () => {
      const body = await unwrapJson(
        () =>
          apiClient.api.teams["slug-available"].$get({
            query: { slug: trimmed, excludeTeamId },
          }),
        "Failed to check slug",
      );

      return body.data;
    },
  });

  if (!enabled || isEmpty) {
    return { state: "idle" };
  }

  if (!isValidFormat) {
    return { state: "invalid" };
  }

  if (!settled || query.isPending || query.isFetching) {
    return { state: "checking" };
  }

  if (query.data === undefined) {
    return { state: "checking" };
  }

  if (query.data.available) {
    return { state: "available" };
  }

  return { state: "unavailable" };
}
