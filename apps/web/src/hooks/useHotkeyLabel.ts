"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { Hotkey } from "./useGlobalToggleHotkey";

const COARSE_POINTER_QUERY = "(pointer: coarse)";
const APPLE_PLATFORM_PATTERN = /mac|iphone|ipad|ipod/iu;

function subscribePointer(listener: () => void): () => void {
  const media = window.matchMedia(COARSE_POINTER_QUERY);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}

function getServerSnapshot(): undefined {
  return undefined;
}

function hotkeyLabel({ key, shift }: Hotkey): string {
  const letter = key.toUpperCase();

  if (APPLE_PLATFORM_PATTERN.test(navigator.userAgent)) {
    return shift === true ? `⌘⇧${letter}` : `⌘${letter}`;
  }

  return shift === true ? `Ctrl+Shift+${letter}` : `Ctrl+${letter}`;
}

export function useHotkeyLabel(hotkey: Hotkey): string | undefined {
  const { key, shift } = hotkey;

  const getSnapshot = useCallback(
    () =>
      window.matchMedia(COARSE_POINTER_QUERY).matches ? undefined : hotkeyLabel({ key, shift }),
    [key, shift],
  );

  return useSyncExternalStore(subscribePointer, getSnapshot, getServerSnapshot);
}
