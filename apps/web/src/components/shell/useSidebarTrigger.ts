"use client";

import { useCallback, useRef, type RefCallback, type RefObject } from "react";

interface SidebarTrigger {
  attachTrigger: RefCallback<HTMLButtonElement>;
  triggerRef: RefObject<HTMLButtonElement | null>;
}

const handoffAcrossPages = { triggerHeldFocus: false };

export function useSidebarTrigger(): SidebarTrigger {
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const attachTrigger = useCallback((trigger: HTMLButtonElement | null) => {
    triggerRef.current = trigger;

    if (trigger === null) {
      return;
    }

    if (handoffAcrossPages.triggerHeldFocus && document.activeElement === document.body) {
      trigger.focus({ preventScroll: true });
    }

    handoffAcrossPages.triggerHeldFocus = false;

    return () => {
      handoffAcrossPages.triggerHeldFocus = document.activeElement === trigger;
      triggerRef.current = null;
    };
  }, []);

  return { attachTrigger, triggerRef };
}
