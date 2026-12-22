import { time } from "@automark/shared/constants";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTickClock } from "../../src/lib/tick-clock";

const START = Date.parse("2026-12-02T10:00:00.000Z");

describe("createTickClock", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: START });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("runs one timer for any number of subscribers, each reading the same time every tick", () => {
    const clock = createTickClock(time.ONE_SECOND);
    const seen: number[][] = [[], [], []];

    seen.forEach((reads) => {
      clock.subscribe(() => {
        reads.push(clock.getSnapshot());
      });
    });

    expect(vi.getTimerCount()).toBe(1);

    vi.advanceTimersByTime(3 * time.ONE_SECOND);

    expect(seen).toEqual(
      [0, 1, 2].map(() => [
        START + time.ONE_SECOND,
        START + 2 * time.ONE_SECOND,
        START + 3 * time.ONE_SECOND,
      ]),
    );
  });

  it("stops its timer once the last subscriber leaves and starts afresh for the next", () => {
    const clock = createTickClock(time.ONE_SECOND);
    const first = vi.fn();
    const leaveFirst = clock.subscribe(first);
    const leaveSecond = clock.subscribe(vi.fn());

    leaveFirst();
    expect(vi.getTimerCount()).toBe(1);

    leaveSecond();
    expect(vi.getTimerCount()).toBe(0);

    vi.advanceTimersByTime(5 * time.ONE_SECOND);
    const again = vi.fn();
    clock.subscribe(again);
    vi.advanceTimersByTime(time.ONE_SECOND);

    expect(first).not.toHaveBeenCalled();
    expect(again).toHaveBeenCalledTimes(1);
    expect(clock.getSnapshot()).toBe(START + 6 * time.ONE_SECOND);
  });

  it("reads the current time before anyone subscribes", () => {
    const clock = createTickClock(time.ONE_SECOND);

    expect(clock.getSnapshot()).toBe(START);
  });

  it("gives server rendering a fixed 0 whatever the clock's subscribers or time", () => {
    const clock = createTickClock(time.ONE_SECOND);

    expect(clock.getServerSnapshot()).toBe(0);

    clock.subscribe(vi.fn());
    vi.advanceTimersByTime(3 * time.ONE_SECOND);

    expect(clock.getSnapshot()).toBe(START + 3 * time.ONE_SECOND);
    expect(clock.getServerSnapshot()).toBe(0);
  });
});
