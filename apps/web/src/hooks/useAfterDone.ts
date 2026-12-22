"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import { toast } from "sonner";

const AFTER_DONE_MS = 450;

export interface AfterDone {
  afterDone: (message?: string) => void;
}

export function useAfterDone(onAfterDone: () => void): AfterDone {
  const onAfterDoneRef = useRef(onAfterDone);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(false);

  useEffect(() => {
    onAfterDoneRef.current = onAfterDone;
  }, [onAfterDone]);

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;

      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  const afterDone = useCallback((message?: string) => {
    if (message !== undefined) {
      toast.success(message);
    }

    if (!mountedRef.current) {
      return;
    }

    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
    }

    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      onAfterDoneRef.current();
    }, AFTER_DONE_MS);
  }, []);

  return useMemo(() => ({ afterDone }), [afterDone]);
}
