"use client";

import { queryKeys } from "@huglead/shared/constants";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { getErrorMessage, unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";
import { useSession } from "./useSession";

const DISCONNECT_FAILED = "Couldn't disconnect Google, try again.";

export function useDisconnectGoogle() {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();
  const { refetch: refetchSession } = useSession();

  return useMutation<void, Error>({
    mutationFn: async () => {
      await unwrapJson(() => apiClient.api.account.google.disconnect.$post(), DISCONNECT_FAILED);
    },
    onError: (error) => {
      toast.error(getErrorMessage(error, DISCONNECT_FAILED));
    },
    onSuccess: async () => {
      toast.success("Google disconnected");
      await queryClient.invalidateQueries({ queryKey: queryKeys.connectedAccounts() });
      await refetchSession();
    },
  });
}
