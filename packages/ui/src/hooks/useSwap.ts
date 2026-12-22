"use client";

import {
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { type MorphAxis, useSizeMorph } from "./useSizeMorph.js";

interface SwapPrevious {
  content: ReactNode;
}

export interface Swap {
  key: number;
  previous: SwapPrevious | null;
}

interface SwapState extends Swap {
  swapKey: string;
}

export function useSwap(
  ref: RefObject<HTMLElement | null>,
  swapKey: string,
  content: ReactNode,
  outMs: number,
  axis: MorphAxis = "width",
): Swap {
  const [state, setState] = useState<SwapState>({ key: 0, previous: null, swapKey });
  const shownRef = useRef<ReactNode>(content);

  if (state.swapKey !== swapKey) {
    setState((current) =>
      current.swapKey === swapKey
        ? current
        : { key: current.key + 1, previous: { content: shownRef.current }, swapKey },
    );
  }

  const { key, previous } = state;
  const hasPrevious = previous !== null;

  useEffect(() => {
    if (!hasPrevious) {
      return;
    }

    const timer = setTimeout(() => {
      setState((current) => (current.key === key ? { ...current, previous: null } : current));
    }, outMs);
    return () => clearTimeout(timer);
  }, [hasPrevious, key, outMs]);

  useLayoutEffect(() => {
    shownRef.current = content;
  });

  useSizeMorph(ref, key, axis);

  return { key, previous };
}
