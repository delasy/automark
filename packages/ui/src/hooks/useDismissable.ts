"use client";

import { type RefObject, useEffect } from "react";
import { isTopmostOverlay, registerOverlay } from "../overlay-stack.js";

export interface DismissableOptions {
  closeOnOutsideClick?: boolean;
  escapeScope?: HTMLElement | null;
  ignoreComposingEscape?: boolean;
}

function isEscapeWithinScope(scope: HTMLElement | null, target: EventTarget | null): boolean {
  if (scope === null) {
    return true;
  }

  return target instanceof Node && scope.contains(target);
}

export function useDismissable(
  open: boolean,
  onDismiss: () => void,
  keepOpenWithin?: RefObject<HTMLElement | null>,
  {
    closeOnOutsideClick = true,
    escapeScope = null,
    ignoreComposingEscape = false,
  }: DismissableOptions = {},
): void {
  useEffect(() => {
    if (!open) {
      return;
    }

    const token = Symbol("popover");
    const unregister = registerOverlay(token, "popover");

    const handleWindowClick = (event: MouseEvent) => {
      const container = keepOpenWithin?.current ?? null;

      if (container !== null && event.target instanceof Node && container.contains(event.target)) {
        return;
      }

      onDismiss();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.key !== "Escape" ||
        (ignoreComposingEscape && event.isComposing) ||
        !isTopmostOverlay(token) ||
        !isEscapeWithinScope(escapeScope, event.target)
      ) {
        return;
      }

      event.preventDefault();
      onDismiss();
    };

    const id = closeOnOutsideClick
      ? window.setTimeout(() => window.addEventListener("click", handleWindowClick), 0)
      : undefined;
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.clearTimeout(id);
      window.removeEventListener("click", handleWindowClick);
      window.removeEventListener("keydown", handleKeyDown);
      unregister();
    };
  }, [closeOnOutsideClick, escapeScope, ignoreComposingEscape, keepOpenWithin, open, onDismiss]);
}
