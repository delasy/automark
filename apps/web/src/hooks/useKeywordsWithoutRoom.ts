"use client";

import { queryKeys, time } from "@huglead/shared/constants";
import type { KeywordsWithoutRoomDto, ProductDto } from "@huglead/shared/dtos";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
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
  const queryClient = useQueryClient();
  const isAfterPageData = useAfterPageData();
  const askedKeywords = useRef(keywords);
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

  useEffect(() => {
    if (askedKeywords.current === keywords) {
      return;
    }

    const refetch = setTimeout(() => {
      askedKeywords.current = keywords;
      void queryClient.invalidateQueries({
        queryKey: queryKeys.keywordsWithoutRoom(organizationId, keywords),
      });
    }, time.FIFTEEN_SECONDS);

    return () => clearTimeout(refetch);
  }, [keywords, organizationId, queryClient]);

  return data;
}
