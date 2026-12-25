"use client";

import { queryKeys } from "@huglead/shared/constants";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";
import { useSession } from "./useSession";

interface AcceptedInvite {
  organizationId: string;
  organizationSlug: string;
}

export function useAcceptInvite() {
  const apiClient = useApiClient();
  const session = useSession();
  const queryClient = useQueryClient();
  const userId = session.data?.user.id ?? null;

  return useMutation<AcceptedInvite, Error, { token: string }>({
    mutationFn: async ({ token }) => {
      const body = await unwrapJson(
        () => apiClient.api.invites[":token"].accept.$post({ param: { token } }),
        "Couldn't accept the invite. Try again.",
      );

      return body.data;
    },
    onSuccess: () => {
      if (userId === null) {
        return;
      }

      void queryClient.invalidateQueries({ queryKey: queryKeys.organizations(userId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.organizationLast(userId) });
    },
  });
}
