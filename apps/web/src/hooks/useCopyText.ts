"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { copyText } from "../lib/clipboard";

export type CopyOutcome = "copied" | "idle" | "refused";

interface UseCopyTextOptions {
  copiedForMs?: number;
}

interface UseCopyText<T extends HTMLElement> {
  copy: (text: string) => Promise<void>;
  outcome: CopyOutcome;
  textRef: RefObject<T | null>;
}

export function useCopyText<T extends HTMLElement>({
  copiedForMs,
}: UseCopyTextOptions = {}): UseCopyText<T> {
  const textRef = useRef<T>(null);
  const [outcome, setOutcome] = useState<CopyOutcome>("idle");

  useEffect(() => {
    if (outcome !== "copied" || copiedForMs === undefined) {
      return;
    }

    const timer = setTimeout(() => setOutcome("idle"), copiedForMs);
    return () => clearTimeout(timer);
  }, [copiedForMs, outcome]);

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
