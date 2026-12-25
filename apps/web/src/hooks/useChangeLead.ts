"use client";

import { queryKeys } from "@huglead/shared/constants";
import type { LeadDetailsDto, MessageChannel, RejectionCode } from "@huglead/shared/dtos";
import type { ButtonStatus } from "@huglead/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

export interface LeadRef {
  leadId: string;
  onChanged: (lead: LeadDetailsDto) => void;
  organizationId: string;
}

export type LeadChange =
  | { reason: RejectionCode | null; type: "reject" }
  | { type: "undo_rejection" }
  | { channel: MessageChannel; type: "mark_sent" }
  | { type: "undo_sent" };

const FAILURES: Record<LeadChange["type"], string> = {
  mark_sent: "Failed to mark the lead as sent",
  reject: "Failed to reject the lead",
  undo_rejection: "Failed to undo the rejection",
  undo_sent: "Failed to undo the sent mark",
};

export function useChangeLead({ leadId, onChanged, organizationId }: LeadRef) {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();
  const lead = apiClient.api.organizations[":organizationId"].leads[":leadId"];
  const param = { leadId, organizationId };
  const listsKey = queryKeys.leadLists(organizationId);

  const request = async (change: LeadChange) => {
    switch (change.type) {
      case "mark_sent":
        return lead.sent.$put({ json: { channel: change.channel }, param });
      case "undo_sent":
        return lead.sent.$delete({ param });
      case "reject":
        return lead.rejection.$put({ json: { reason: change.reason }, param });
      case "undo_rejection":
        return lead.rejection.$delete({ param });
    }
  };

  const mutation = useMutation<LeadDetailsDto, Error, LeadChange>({
    mutationFn: async (change) => {
      const body = await unwrapJson(() => request(change), FAILURES[change.type]);
      return body.data;
    },
    mutationKey: listsKey,
    onMutate: async () => queryClient.cancelQueries({ queryKey: listsKey }),
    onSettled: () => {
      if (queryClient.isMutating({ mutationKey: listsKey }) === 1) {
        void queryClient.invalidateQueries({ queryKey: listsKey });
      }
    },
    onSuccess: (changed) => {
      queryClient.setQueryData(queryKeys.lead(organizationId, leadId), changed);
      onChanged(changed);
    },
    scope: { id: `lead:${leadId}` },
  });

  return {
    change: mutation.mutate,
    pendingReason:
      mutation.isPending && mutation.variables.type === "reject"
        ? mutation.variables.reason
        : undefined,
    statusOf: (type: LeadChange["type"]): ButtonStatus => {
      if (mutation.variables?.type !== type) {
        return "idle";
      }

      return mutation.isPending ? "pending" : mutation.isError ? "error" : "idle";
    },
  };
}

export type ChangeLead = ReturnType<typeof useChangeLead>;
