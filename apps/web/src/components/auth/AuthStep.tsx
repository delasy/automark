"use client";

import { m, useReducedMotion } from "motion/react";
import { useEffect, useRef, type ReactNode } from "react";
import { useIsHydrated } from "../../hooks/useIsHydrated";
import { focusQuietly, watchInputModality } from "./input-modality";

interface AuthStepProps {
  autoFocus?: boolean;
  children: ReactNode;
  stepKey: string;
}

const AUTOFOCUS_SELECTOR = "input:not([type=checkbox]):not([type=hidden]):not([disabled])";

const STEP_EASE = [0.16, 1, 0.3, 1] as const;
const STEP_INITIAL = { opacity: 0, y: 6 } as const;
const STEP_ANIMATE = { opacity: 1, y: 0 } as const;
const STEP_TRANSITION = { duration: 0.2, ease: STEP_EASE } as const;

export function AuthStep({ autoFocus = true, children, stepKey }: Readonly<AuthStepProps>) {
  const reducedMotion = useReducedMotion() ?? false;
  const animatesIn = useIsHydrated() && !reducedMotion;
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;

    if (container === null) {
      return undefined;
    }

    watchInputModality(container.ownerDocument);

    if (!autoFocus) {
      return undefined;
    }

    const focusTimer = scheduleFocus(container);

    return () => {
      clearTimeout(focusTimer);
    };
  }, [autoFocus, stepKey]);

  return (
    <m.div
      key={stepKey}
      animate={STEP_ANIMATE}
      initial={animatesIn ? STEP_INITIAL : false}
      ref={containerRef}
      transition={STEP_TRANSITION}
    >
      {children}
    </m.div>
  );
}

function scheduleFocus(container: HTMLElement): ReturnType<typeof setTimeout> {
  return setTimeout(() => {
    if (isFocusClaimed(container.ownerDocument)) {
      return;
    }

    const input = container.querySelector<HTMLInputElement>(AUTOFOCUS_SELECTOR);

    if (input !== null) {
      focusQuietly(input);
    }
  }, 70);
}

function isFocusClaimed(doc: Document): boolean {
  const active = doc.activeElement;
  return active !== null && active !== doc.body && active !== doc.documentElement;
}
