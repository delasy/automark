"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

interface ClearClientSessionOptions {
  refetchActive?: boolean;
}

export function useClearClientSession(): (options?: ClearClientSessionOptions) => void {
  const queryClient = useQueryClient();

  return useCallback(
    (options?: ClearClientSessionOptions) => {
      queryClient.getMutationCache().clear();

      if (options?.refetchActive === true) {
        void queryClient.resetQueries();
      } else {
        queryClient.removeQueries();
      }
    },
    [queryClient],
  );
}
