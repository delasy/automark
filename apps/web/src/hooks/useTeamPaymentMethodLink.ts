"use client";

import type { TeamPaymentMethodLinkDto } from "@automark/shared/dtos";
import { useMutation } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

interface TeamPaymentMethodLinkVars {
  teamId: string;
}

export function useTeamPaymentMethodLink() {
  const apiClient = useApiClient();

  return useMutation<TeamPaymentMethodLinkDto, Error, TeamPaymentMethodLinkVars>({
    mutationFn: async ({ teamId }) => {
      const body = await unwrapJson(
        () =>
          apiClient.api.teams[":teamId"].subscription["payment-method"].$post({
            param: { teamId },
          }),
        "Failed to open the payment method",
      );

      return body.data;
    },
  });
}
