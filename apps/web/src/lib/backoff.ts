export function withJitter(delayMs: number, ratio: number): number {
  return delayMs + Math.random() * delayMs * ratio;
}
