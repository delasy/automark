import { afterEach, describe, expect, it, vi } from "vitest";
import { runWhenIdle } from "../../src/lib/run-when-idle";

const FALLBACK_DELAY_MS = 200;

function scheduleTwoAndCancelFirst(ran: string[]): void {
  const cancelFirst = runWhenIdle(() => ran.push("first"));
  runWhenIdle(() => ran.push("second"));
  cancelFirst();
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("runWhenIdle", () => {
  it("runs a callback once the browser is idle, unless it was cancelled first", () => {
    const pending = new Map<number, IdleRequestCallback>();
    let nextId = 0;
    vi.stubGlobal("window", {
      requestIdleCallback: (callback: IdleRequestCallback) => {
        nextId += 1;
        pending.set(nextId, callback);
        return nextId;
      },
      cancelIdleCallback: (id: number) => {
        pending.delete(id);
      },
    });
    const ran: string[] = [];

    scheduleTwoAndCancelFirst(ran);
    const beforeIdle = [...ran];
    for (const callback of pending.values()) {
      callback({ didTimeout: false, timeRemaining: () => 50 });
    }

    expect({ beforeIdle, afterIdle: ran }).toEqual({ beforeIdle: [], afterIdle: ["second"] });
  });

  it("falls back to a short timer where the browser has no idle callbacks, which cancelling clears", () => {
    vi.useFakeTimers();
    vi.stubGlobal("window", {
      setTimeout: (callback: () => void, ms: number) => setTimeout(callback, ms),
      clearTimeout: (id: ReturnType<typeof setTimeout>) => {
        clearTimeout(id);
      },
    });
    const ran: string[] = [];

    scheduleTwoAndCancelFirst(ran);
    vi.advanceTimersByTime(FALLBACK_DELAY_MS - 1);
    const beforeDelay = [...ran];
    vi.advanceTimersByTime(1);

    expect({ beforeDelay, afterDelay: ran }).toEqual({ beforeDelay: [], afterDelay: ["second"] });
  });
});
