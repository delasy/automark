import { time } from "@automark/shared/constants";

const IDLE_TIMEOUT_MS = 2 * time.ONE_SECOND;
const FALLBACK_DELAY_MS = 200;

export function runWhenIdle(callback: () => void): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(callback, { timeout: IDLE_TIMEOUT_MS });
    return () => window.cancelIdleCallback(id);
  }

  const id = window.setTimeout(callback, FALLBACK_DELAY_MS);
  return () => window.clearTimeout(id);
}
