"use client";

import { type RefObject, useEffect, useRef } from "react";

export function useKeepFocusWhenFull<T extends HTMLElement>(
  isFull: boolean,
  isClosed: boolean,
): RefObject<T | null> {
  const ref = useRef<T>(null);
  const before = useRef({ isClosed, isFull });

  useEffect(() => {
    const hasFilled = isFull && !before.current.isFull;
    const hasClosed = isClosed && !before.current.isClosed;

    if ((hasFilled || hasClosed) && document.activeElement === document.body) {
      ref.current?.focus({ preventScroll: true });
    }

    before.current = { isClosed, isFull };
  });

  return ref;
}
