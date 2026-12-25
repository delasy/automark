"use client";

import { useRef, useState, type RefObject } from "react";
import { copyText } from "../lib/clipboard";

export type CopyOutcome = "copied" | "idle" | "refused";

interface UseCopyText<T extends HTMLElement> {
  copy: (text: string) => Promise<void>;
  outcome: CopyOutcome;
  textRef: RefObject<T | null>;
}

export function useCopyText<T extends HTMLElement>(): UseCopyText<T> {
  const textRef = useRef<T>(null);
  const [outcome, setOutcome] = useState<CopyOutcome>("idle");

  const copy = async (text: string) => {
    setOutcome("idle");

    if (await copyText(text)) {
      setOutcome("copied");
      return;
    }

    if (textRef.current !== null) {
      window.getSelection()?.selectAllChildren(textRef.current);
    }

    setOutcome("refused");
  };

  return { copy, outcome, textRef };
}
