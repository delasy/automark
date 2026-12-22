export const EASE_TRAVEL = "cubic-bezier(0.45, 0, 0.1, 1)";
export const EASE_QUICK = "cubic-bezier(0.3, 0.75, 0.1, 1)";
export const EASE_ARRIVAL = [0.25, 0.8, 0.25, 1] as const;

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}
