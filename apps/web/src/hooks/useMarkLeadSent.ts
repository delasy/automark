"use client";

import { queryKeys } from "@huglead/shared/constants";
import type { LeadDetailsDto, MessageChannel } from "@huglead/shared/dtos";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

interface MarkLeadSentVars {
  channel: MessageChannel;
  leadId: string;
  organizationId: string;
}

export function useMarkLeadSent() {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();

  return useMutation<LeadDetailsDto, Error, MarkLeadSentVars>({
    mutationFn: async ({ channel, leadId, organizationId }) => {
      const body = await unwrapJson(
        () =>
          apiClient.api.organizations[":organizationId"].leads[":leadId"].sent.$put({
            json: { channel },
            param: { leadId, organizationId },
          }),
        "Failed to mark the lead as sent",
      );

      return body.data;
    },
    onSuccess: (lead, { leadId, organizationId }) => {
      queryClient.setQueryData(queryKeys.lead(organizationId, leadId), lead);
      void queryClient.invalidateQueries({ queryKey: queryKeys.leadLists(organizationId) });
    },
  });
}
