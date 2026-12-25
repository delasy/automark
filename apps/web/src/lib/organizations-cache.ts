import { queryKeys } from "@huglead/shared/constants";
import type { InvalidateOptions, QueryClient } from "@tanstack/react-query";

export function invalidateOrganizationsData(
  queryClient: QueryClient,
  options?: InvalidateOptions,
): Promise<void> {
  return queryClient.invalidateQueries({ queryKey: queryKeys.organizationsRoot() }, options);
}
