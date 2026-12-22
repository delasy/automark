"use client";

import { runWhenIdle } from "../lib/run-when-idle";
import { useAfterClientSettles } from "./useAfterClientSettles";

export function useAfterPageData(): boolean {
  return useAfterClientSettles(runWhenIdle, true);
}
