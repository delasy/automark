"use client";

import {
  focusEdge,
  isTopmostOverlay,
  lockBodyScroll,
  registerOverlay,
  trapTab,
  useUiScope,
} from "@huglead/ui";
import { useEffect, type RefObject } from "react";

export interface UseOverlayDialogOptions {
  onClose: () => void;
  open: boolean;
  panelRef: RefObject<HTMLElement | null>;
  triggerRef: RefObject<HTMLElement | null>;
}

function ownsFocus(panel: HTMLElement): boolean {
  const active = document.activeElement;
  return active === null || active === document.body || panel.contains(active);
}

function returnFocus(panel: HTMLElement, triggerRef: RefObject<HTMLElement | null>): void {
  if (ownsFocus(panel)) {
    triggerRef.current?.focus();
  }
}

export function useOverlayDialog({
  onClose,
  open,
  panelRef,
  triggerRef,
}: Readonly<UseOverlayDialogOptions>): void {
  const contained = useUiScope().portalContainer !== null;

  useEffect(() => {
    const panel = panelRef.current;

    if (!open || panel === null) {
      return;
    }

    const token = Symbol("overlay");
    const unregister = registerOverlay(token, "overlay");
    const releaseScroll = contained ? undefined : lockBodyScroll();

    panel.focus({ preventScroll: true });

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !isTopmostOverlay(token)) {
        return;
      }

      const insidePanel = event.target instanceof Node && panel.contains(event.target);

      if (contained && !insidePanel) {
        return;
      }

      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }

      if (event.key !== "Tab") {
        return;
      }

      if (panel.contains(document.activeElement)) {
        trapTab(panel, event);
        return;
      }

      if (contained) {
        return;
      }

      event.preventDefault();
      focusEdge(panel, event.shiftKey);
    };

    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      releaseScroll?.();
      unregister();
      returnFocus(panel, triggerRef);
    };
  }, [contained, onClose, open, panelRef, triggerRef]);
}
