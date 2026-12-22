import { queryKeys } from "@automark/shared/constants";
import type { InvalidateOptions, QueryClient } from "@tanstack/react-query";

export function invalidateTeamsData(
  queryClient: QueryClient,
  options?: InvalidateOptions,
): Promise<void> {
  return queryClient.invalidateQueries({ queryKey: queryKeys.teamsRoot() }, options);
}
