"use client";

import { usePresence as useMotionPresence } from "motion/react";
import { type RefObject, useEffectEvent, useLayoutEffect } from "react";
import { prefersReducedMotion } from "../motion.js";

export interface ExitMotion {
  easing: string;
  panel: Keyframe[];
  panelMs: number;
}

const BACKDROP_MS = 150;

function startExit(
  panel: HTMLElement | null,
  backdrop: HTMLElement | null,
  exit: ExitMotion,
): Animation[] {
  if (prefersReducedMotion()) {
    return [];
  }

  const animations: Animation[] = [];

  if (backdrop !== null) {
    animations.push(
      backdrop.animate([{ opacity: 0 }], {
        duration: BACKDROP_MS,
        easing: exit.easing,
        fill: "forwards",
      }),
    );
  }

  if (panel !== null) {
    animations.push(
      panel.animate(exit.panel, {
        duration: exit.panelMs,
        easing: exit.easing,
        fill: "forwards",
      }),
    );
  }

  return animations;
}

export function useExitMotion(
  panelRef: RefObject<HTMLElement | null>,
  backdropRef: RefObject<HTMLElement | null> | null,
  exit: ExitMotion,
): void {
  const [present, safeToRemove] = useMotionPresence();

  const remove = useEffectEvent(() => {
    safeToRemove?.();
  });

  useLayoutEffect(() => {
    if (present) {
      return;
    }

    const animations = startExit(panelRef.current, backdropRef?.current ?? null, exit);
    let cancelled = false;

    void Promise.allSettled(animations.map((animation) => animation.finished)).then(() => {
      if (!cancelled) {
        remove();
      }
    });

    return () => {
      cancelled = true;
      animations.forEach((animation) => animation.cancel());
    };
  }, [backdropRef, exit, panelRef, present]);
}
