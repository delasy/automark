"use client";

import { useEffect } from "react";
import { shouldIgnoreKey } from "../lib/should-ignore-key";

export interface Hotkey {
  key: string;
  shift?: boolean;
}

export function useGlobalToggleHotkey(hotkey: Hotkey, toggle: (() => void) | undefined): void {
  const { key } = hotkey;
  const requireShift = hotkey.shift === true;

  useEffect(() => {
    if (toggle === undefined) {
      return;
    }

    const lowered = key.toLowerCase();

    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== lowered) {
        return;
      }

      if (!(event.metaKey || event.ctrlKey)) {
        return;
      }

      if (event.altKey) {
        return;
      }

      if (requireShift ? !event.shiftKey : event.shiftKey) {
        return;
      }

      if (shouldIgnoreKey(event.target)) {
        return;
      }

      event.preventDefault();
      toggle();
    };

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [key, requireShift, toggle]);
}
