import { time } from "@automark/shared/constants";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { withJitter } from "../../src/lib/backoff";

describe("withJitter", () => {
  it("waits at least the delay and at most the delay plus its jitter share", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: time.ONE_MINUTE }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (delayMs, ratio) => {
          const jittered = withJitter(delayMs, ratio);

          expect(jittered).toBeGreaterThanOrEqual(delayMs);
          expect(jittered).toBeLessThanOrEqual(delayMs + delayMs * ratio);
        },
      ),
    );
  });
});
