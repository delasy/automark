"use client";

import { type RefObject, useEffect } from "react";

export function useFocusOnProblem(
  inputRef: RefObject<HTMLInputElement | null>,
  problem: object | null,
): void {
  useEffect(() => {
    if (problem !== null) {
      inputRef.current?.focus();
    }
  }, [inputRef, problem]);
}
