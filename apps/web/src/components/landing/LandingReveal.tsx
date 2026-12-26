"use client";

import { prefersReducedMotion } from "@huglead/ui";
import { type ReactNode, useEffect, useRef, useState } from "react";

type RevealState = "shown" | "waiting";

interface LandingRevealProps {
  children: ReactNode;
  className?: string;
}

const SHARE_IN_VIEW = 0.15;
const SHARE_OF_VIEWPORT = 0.2;
const THRESHOLDS = Array.from({ length: 51 }, (_, step) => step / 100);

function isInView({
  boundingClientRect,
  intersectionRatio,
  intersectionRect,
  rootBounds,
}: IntersectionObserverEntry): boolean {
  const viewportHeight = rootBounds?.height ?? window.innerHeight;

  return (
    intersectionRatio >= SHARE_IN_VIEW ||
    intersectionRect.height >= viewportHeight * SHARE_OF_VIEWPORT ||
    boundingClientRect.bottom <= 0
  );
}

export function LandingReveal({ children, className }: Readonly<LandingRevealProps>) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<RevealState>();

  useEffect(() => {
    const element = ref.current;

    if (
      element === null ||
      prefersReducedMotion() ||
      element.getBoundingClientRect().top < window.innerHeight
    ) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some(isInView)) {
          observer.disconnect();
          setState("shown");
        } else {
          setState("waiting");
        }
      },
      { threshold: THRESHOLDS },
    );
    observer.observe(element);

    return () => observer.disconnect();
  }, []);

  return (
    <div className={className} data-reveal={state} ref={ref}>
      {children}
    </div>
  );
}
