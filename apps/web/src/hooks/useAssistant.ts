"use client";

import { queryKeys } from "@huglead/shared/constants";
import { useQuery } from "@tanstack/react-query";
import { fetchAssistant, type Assistant } from "../lib/oauth-consent";

export function useAssistant(clientId: string) {
  return useQuery<Assistant | null>({
    queryKey: queryKeys.oauthClient(clientId),
    queryFn: () => fetchAssistant(clientId),
  });
}
