"use client";

import { useSyncExternalStore } from "react";

function noopSubscribe(): () => void {
  return () => {};
}

function getCurrentYear(): number {
  return new Date().getFullYear();
}

export function CopyrightYear() {
  const year = useSyncExternalStore(noopSubscribe, getCurrentYear, getCurrentYear);
  return <>{year}</>;
}
