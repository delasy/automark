"use client";

import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

export type ScheduleCallback = (callback: () => void) => () => void;

function isClientBusy(queryClient: QueryClient): boolean {
  return queryClient.isFetching() + queryClient.isMutating() > 0;
}

export function useAfterClientSettles(schedule: ScheduleCallback, enabled: boolean): boolean {
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (isOpen || !enabled) {
      return undefined;
    }

    let cancelScheduled: (() => void) | undefined;

    const scheduleOpen = (): void => {
      if (cancelScheduled !== undefined || isClientBusy(queryClient)) {
        return;
      }

      cancelScheduled = schedule(() => {
        cancelScheduled = undefined;

        if (!isClientBusy(queryClient)) {
          setIsOpen(true);
        }
      });
    };

    const unsubscribeQueries = queryClient.getQueryCache().subscribe(scheduleOpen);
    const unsubscribeMutations = queryClient.getMutationCache().subscribe(scheduleOpen);
    scheduleOpen();

    return () => {
      cancelScheduled?.();
      unsubscribeQueries();
      unsubscribeMutations();
    };
  }, [enabled, isOpen, queryClient, schedule]);

  return isOpen;
}
