"use client";

import { queryKeys } from "@huglead/shared/constants";
import type { MessagePreviewDto } from "@huglead/shared/dtos";
import { useQuery } from "@tanstack/react-query";
import { isMissing, unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

const MAX_RETRIES = 2;

interface MessagePreviewOptions {
  isEnabled: boolean;
  leadId: string | null;
  organizationId: string;
  subject: string | null;
  text: string;
}

export function useMessagePreview({
  isEnabled,
  leadId,
  organizationId,
  subject,
  text,
}: MessagePreviewOptions) {
  const apiClient = useApiClient();

  return useQuery<MessagePreviewDto>({
    enabled: isEnabled,
    queryKey: queryKeys.messagePreview(organizationId, subject, text, leadId),
    queryFn: async () => {
      const body = await unwrapJson(
        () =>
          apiClient.api.organizations[":organizationId"].messages.preview.$post({
            json: { leadId, subject, text },
            param: { organizationId },
          }),
        "Failed to load the preview",
      );

      return body.data;
    },
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[1] === organizationId ? previous : undefined,
    retry: (failureCount, error) => !isMissing(error) && failureCount < MAX_RETRIES,
    staleTime: 0,
  });
}
