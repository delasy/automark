"use client";

import { AnimatePresence, useIsPresent } from "motion/react";
import { Fragment, type ReactNode, useState } from "react";

export interface PresenceControl {
  exiting: boolean;
}

export function usePresence(): PresenceControl {
  return { exiting: !useIsPresent() };
}

function isShown(node: ReactNode): boolean {
  return node !== null && node !== undefined && typeof node !== "boolean";
}

interface PresenceProps {
  children?: ReactNode;
}

export function Presence({ children }: Readonly<PresenceProps>) {
  const shown = isShown(children);
  const { exiting: parentExiting } = usePresence();
  const [generation, setGeneration] = useState({ key: 0, shown });

  if (generation.shown !== shown) {
    setGeneration({ key: shown ? generation.key + 1 : generation.key, shown });
  }

  return (
    <AnimatePresence propagate>
      {shown && !parentExiting ? <Fragment key={generation.key}>{children}</Fragment> : null}
    </AnimatePresence>
  );
}
