"use client";

import { queryKeys, time } from "@huglead/shared/constants";
import type { KeywordsWithoutRoomDto, ProductDto } from "@huglead/shared/dtos";
import { useQuery } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";
import { useAfterPageData } from "./useAfterPageData";

const ANSWERS_AFTER_A_CHANGE = 5;

interface UseKeywordsWithoutRoomOptions {
  isLapsed: boolean;
  organizationId: string;
  product: Pick<ProductDto, "keywords" | "status">;
}

export function useKeywordsWithoutRoom({
  isLapsed,
  organizationId,
  product: { keywords, status },
}: UseKeywordsWithoutRoomOptions): KeywordsWithoutRoomDto {
  const apiClient = useApiClient();
  const isAfterPageData = useAfterPageData();
  const { data = [] } = useQuery<KeywordsWithoutRoomDto>({
    enabled: isAfterPageData && !isLapsed && status === "ready" && keywords.length > 0,
    queryFn: async () => {
      const body = await unwrapJson(
        () =>
          apiClient.api.organizations[":organizationId"].product["keywords-without-room"].$get({
            param: { organizationId },
          }),
        "Failed to load which keywords are searched for",
      );

      return body.data;
    },
    queryKey: queryKeys.keywordsWithoutRoom(organizationId, keywords),
    refetchInterval: ({ state: { data: answer = [], dataUpdateCount } }) =>
      answer.length > 0 && dataUpdateCount < ANSWERS_AFTER_A_CHANGE ? time.FIFTEEN_SECONDS : false,
  });

  return data;
}
