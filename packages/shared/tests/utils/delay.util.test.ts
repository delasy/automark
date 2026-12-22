import { afterEach, describe, expect, it, vi } from "vitest";
import { delay } from "../../src/utils/delay.util.js";

describe("delay", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("resolves after the given number of milliseconds", async () => {
    vi.useFakeTimers();

    let resolved = false;
    const promise = delay(1500).then(() => {
      resolved = true;
    });

    expect(resolved).toBe(false);

    await vi.advanceTimersByTimeAsync(1499);
    expect(resolved).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    await promise;
    expect(resolved).toBe(true);
  });

  it("resolves with undefined", async () => {
    vi.useFakeTimers();

    const promise = delay(0);
    await vi.advanceTimersByTimeAsync(0);

    await expect(promise).resolves.toBeUndefined();
  });
});
