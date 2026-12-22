"use client";

import { useMutation } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

export function useRemoveAvatar() {
  const apiClient = useApiClient();

  return useMutation<void, Error, void>({
    mutationFn: async () => {
      await unwrapJson(() => apiClient.api.users.avatar.$delete(), "Couldn't remove your avatar");
    },
  });
}
