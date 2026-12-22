"use client";

import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from "react";
import { usePresence } from "../components/Presence.js";
import { useUiScope } from "../components/UiScope.js";
import { focusEdge, trapTab } from "../focus-trap.js";
import {
  deactivateOutside,
  hasOverlayAbove,
  isOverlaySuperseded,
  isTopmostOverlay,
  lockBodyScroll,
  registerOverlay,
  subscribeToOverlayStack,
} from "../overlay-stack.js";

export interface DismissableOverlay<T extends HTMLElement> {
  isTopmost: boolean;
  panelRef: RefObject<T | null>;
  superseded: boolean;
}

export function useDismissableOverlay<T extends HTMLElement = HTMLDivElement>(
  onClose: () => void,
): DismissableOverlay<T> {
  const active = !usePresence().exiting;
  const panelRef = useRef<T | null>(null);
  const { portalContainer } = useUiScope();
  const [token] = useState(() => Symbol("overlay"));

  const [previouslyFocused] = useState<Element | null>(() =>
    typeof document === "undefined" ? null : document.activeElement,
  );

  const handleClose = useEffectEvent(() => {
    onClose();
  });

  const isStillActive = useEffectEvent(() => active);

  const stackTopmost = useSyncExternalStore(
    subscribeToOverlayStack,
    () => !hasOverlayAbove(token),
    () => true,
  );

  const supersededNow = useSyncExternalStore(
    subscribeToOverlayStack,
    () => !active && isOverlaySuperseded(token),
    () => false,
  );

  const [lastTopmost, setLastTopmost] = useState(stackTopmost);
  const [superseded, setSuperseded] = useState(false);

  if (active && lastTopmost !== stackTopmost) {
    setLastTopmost(stackTopmost);
  }

  if (supersededNow && !superseded) {
    setSuperseded(true);
  }

  useEffect(() => {
    if (!active) {
      return;
    }

    const panel = panelRef.current;
    const unregister = registerOverlay(token, "overlay");
    const releaseScroll = portalContainer === null ? lockBodyScroll() : undefined;
    const reactivateOutside =
      panel === null ? undefined : deactivateOutside(panel, portalContainer ?? document.body);

    if (panel !== null && !panel.contains(document.activeElement)) {
      panel.focus({ preventScroll: true });
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !isTopmostOverlay(token)) {
        return;
      }

      const insidePanel =
        panel !== null && event.target instanceof Node && panel.contains(event.target);
      const atDocumentRoot =
        portalContainer === null &&
        (event.target === document.body || event.target === document.documentElement);

      if (event.key === "Escape") {
        if (insidePanel || atDocumentRoot) {
          event.preventDefault();
          handleClose();
        }

        return;
      }

      if (event.key !== "Tab" || panel === null) {
        return;
      }

      if (insidePanel) {
        trapTab(panel, event);
        return;
      }

      if (atDocumentRoot) {
        event.preventDefault();
        focusEdge(panel, event.shiftKey);
      }
    };

    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      reactivateOutside?.();
      releaseScroll?.();
      unregister();

      if (panel !== null && panel.isConnected && isStillActive()) {
        return;
      }

      if (previouslyFocused instanceof HTMLElement && previouslyFocused.isConnected) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, [active, portalContainer, previouslyFocused, token]);

  return { isTopmost: active ? stackTopmost : lastTopmost, panelRef, superseded };
}
