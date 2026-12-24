"use client";

import { createContext, use, type RefCallback } from "react";

export interface AppFrame {
  attachTrigger: RefCallback<HTMLButtonElement>;
  collapsed: boolean;
  expanded: boolean;
  toggle: () => void;
  toggleShortcut: string | undefined;
}

export const AppFrameContext = createContext<AppFrame | null>(null);

export function useAppFrame(): AppFrame {
  const frame = use(AppFrameContext);

  if (frame === null) {
    throw new Error("useAppFrame must be used inside <AppShell>");
  }

  return frame;
}
