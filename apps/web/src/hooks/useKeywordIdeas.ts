"use client";

import { queryKeys } from "@huglead/shared/constants";
import type { KeywordSuggestionsDto, ProductDto } from "@huglead/shared/dtos";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { keywordIdeasOutcome, type KeywordIdeasOutcome } from "../lib/keyword-ideas";
import { useApiClient } from "../providers/ApiClientProvider";

export interface KeywordIdeas {
  ask: () => void;
  isAsking: boolean;
  outcome: KeywordIdeasOutcome | null;
}

export function useKeywordIdeas(organizationId: string): KeywordIdeas {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();

  const {
    data: answer,
    isIdle,
    isPending,
    mutate,
  } = useMutation<KeywordSuggestionsDto>({
    mutationFn: async () => {
      const body = await unwrapJson(
        () =>
          apiClient.api.organizations[":organizationId"].product["keyword-suggestions"].$post({
            param: { organizationId },
          }),
        "Failed to suggest more keywords",
      );

      return body.data;
    },
    onSuccess: async (suggested) => {
      const queryKey = queryKeys.organizationProduct(organizationId);

      await queryClient.cancelQueries({ queryKey });

      if (suggested.status === "found") {
        const { keywordSuggestions } = suggested.product;
        queryClient.setQueryData<ProductDto | null>(queryKey, (product) => {
          const known = new Set(product?.keywordSuggestions);
          const isOlder = keywordSuggestions.every((suggestion) => known.has(suggestion));
          return product && !isOlder ? { ...product, keywordSuggestions } : product;
        });
      } else if (suggested.reason === "not_ready") {
        await queryClient.invalidateQueries({ queryKey });
      }
    },
  });

  return {
    ask: () => {
      if (!isPending) {
        mutate();
      }
    },
    isAsking: isPending,
    outcome: isIdle || isPending ? null : keywordIdeasOutcome(answer),
  };
}
