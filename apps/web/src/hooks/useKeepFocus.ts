"use client";

import { type RefObject, useRef } from "react";

interface UseKeepFocus<T extends HTMLElement> {
  keepFocus: () => void;
  ref: RefObject<T | null>;
}

export function useKeepFocus<T extends HTMLElement>(): UseKeepFocus<T> {
  const ref = useRef<T>(null);

  return {
    keepFocus: () => {
      const { activeElement, body } = document;

      if (activeElement === body || ref.current?.contains(activeElement) === true) {
        ref.current?.focus({ preventScroll: true });
      }
    },
    ref,
  };
}
