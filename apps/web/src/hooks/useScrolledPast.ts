"use client";

import { useCallback, useSyncExternalStore } from "react";

function subscribeToScroll(onChange: () => void): () => void {
  window.addEventListener("scroll", onChange, { passive: true });
  return () => window.removeEventListener("scroll", onChange);
}

function isScrolledOnServer(): boolean {
  return false;
}

export function useScrolledPast(distance: number): boolean {
  const isScrolled = useCallback(() => window.scrollY > distance, [distance]);

  return useSyncExternalStore(subscribeToScroll, isScrolled, isScrolledOnServer);
}
