"use client";

import { useState, useSyncExternalStore } from "react";
import { createMisclickGuard } from "../lib/misclick-guard";

export function useMisclickGuard(): boolean {
  const [guard] = useState(createMisclickGuard);

  return useSyncExternalStore(guard.subscribe, guard.isGuarding, guard.isGuarding);
}
