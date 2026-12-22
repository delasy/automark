"use client";

import { queryKeys } from "@automark/shared/constants";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";
import { useSession } from "./useSession";

export function useDisconnectGoogle() {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();
  const { refetch: refetchSession } = useSession();

  return useMutation<void, Error>({
    mutationFn: async () => {
      await unwrapJson(
        () => apiClient.api.account.google.disconnect.$post(),
        "Couldn't disconnect Google, try again.",
      );
    },
    onError: (error) => {
      toast.error(error.message);
    },
    onSuccess: async () => {
      toast.success("Google disconnected");
      await queryClient.invalidateQueries({ queryKey: queryKeys.connectedAccounts() });
      await refetchSession();
    },
  });
}
