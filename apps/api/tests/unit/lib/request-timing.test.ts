import type { D1QueryObserver } from "@huglead/db";
import { afterEach, describe, expect, it, vi } from "vitest";

const { d1Observers } = vi.hoisted(() => ({ d1Observers: new Array<D1QueryObserver | null>() }));

vi.mock("@huglead/db", () => ({
  observeD1Queries: (observer: D1QueryObserver | null) => {
    d1Observers.push(observer);
  },
}));

const { addRequestLineFields, recordStage, RequestTiming, runWithRequestTiming, timeStage } =
  await import("../../../src/lib/request-timing.js");

function useClock(start = 0): { advance: (ms: number) => void } {
  let now = start;
  vi.spyOn(performance, "now").mockImplementation(() => now);

  return {
    advance: (ms) => {
      now += ms;
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("RequestTiming", () => {
  it("adds every call to a stage into one entry with its call count", () => {
    const timing = new RequestTiming();

    timing.record("d1", 2.5);
    timing.record("session", 4);
    timing.record("d1", 1.25);

    expect([...timing.stages]).toEqual([
      ["d1", { count: 2, ms: 3.75 }],
      ["session", { count: 1, ms: 4 }],
    ]);
  });

  it("rounds each stage to 0.1ms for a log line", () => {
    const timing = new RequestTiming();

    timing.record("membership", 50.04);
    timing.record("d1", 3.26);
    timing.record("d1", 1);

    expect(timing.roundedStages()).toEqual({
      membership: { count: 1, ms: 50 },
      d1: { count: 2, ms: 4.3 },
    });
  });

  it("measures elapsed time from when the request started", () => {
    const clock = useClock(1_000);
    const timing = new RequestTiming();

    clock.advance(42.5);

    expect(timing.elapsedMs()).toBe(42.5);
  });

  it("splits D1 and Durable Object calls out of the stage fields, zero when there were none", () => {
    const timing = new RequestTiming();

    timing.record("membership", 20.04);

    expect(timing.stageFields()).toEqual({
      d1: { count: 0, ms: 0 },
      do: { count: 0, ms: 0 },
      stages: { membership: { count: 1, ms: 20 } },
    });
  });

  it("logs D1 and Durable Object calls apart from the other stages", () => {
    const timing = new RequestTiming();

    timing.record("d1", 2);
    timing.record("do", 30);
    timing.record("session", 9);

    expect(timing.stageFields()).toEqual({
      d1: { count: 1, ms: 2 },
      do: { count: 1, ms: 30 },
      stages: { session: { count: 1, ms: 9 } },
    });
  });
});

describe("D1 query observer", () => {
  function installedObserver(): D1QueryObserver {
    runWithRequestTiming(new RequestTiming(), () => undefined);
    const [observer, ...others] = d1Observers;

    if (observer === undefined || observer === null || others.length > 0) {
      throw new Error("expected exactly one D1 observer");
    }

    return observer;
  }

  it("is installed once per isolate, however many timing contexts run", () => {
    runWithRequestTiming(new RequestTiming(), () => undefined);
    runWithRequestTiming(new RequestTiming(), () => undefined);

    expect(d1Observers).toHaveLength(1);
  });

  it("counts each query run inside a timing context under d1", () => {
    const record = installedObserver();
    const timing = new RequestTiming();

    runWithRequestTiming(timing, () => {
      record(4.5);
      record(1.5);
    });

    expect(timing.stages.get("d1")).toEqual({ count: 2, ms: 6 });
  });

  it("drops a query run outside any timing context", () => {
    const record = installedObserver();

    expect(() => {
      record(4.5);
    }).not.toThrow();
  });
});

describe("addRequestLineFields", () => {
  it("adds to the line fields of the request it runs in, a later value winning", () => {
    const timing = new RequestTiming();

    runWithRequestTiming(timing, () => {
      addRequestLineFields({ organizationId: "t_1", userId: "u_1" });
      addRequestLineFields({ userId: "u_2" });
    });

    expect(timing.lineFields).toEqual({ organizationId: "t_1", userId: "u_2" });
  });

  it("is a no-op outside a request", () => {
    expect(() => {
      addRequestLineFields({ organizationId: "t_1" });
    }).not.toThrow();
  });
});

describe("recordStage", () => {
  it("adds to the timing of the request it runs in", () => {
    const timing = new RequestTiming();

    runWithRequestTiming(timing, () => {
      recordStage("d1", 3);
    });

    expect(timing.stages.get("d1")).toEqual({ count: 1, ms: 3 });
  });

  it("is a no-op outside a request", () => {
    expect(() => {
      recordStage("d1", 3);
    }).not.toThrow();
  });
});

describe("timeStage", () => {
  it("runs the work as is outside a request", async () => {
    const clock = vi.spyOn(performance, "now");

    await expect(timeStage("membership", async () => "ok")).resolves.toBe("ok");

    expect(clock).not.toHaveBeenCalled();
  });

  it("records the work's wall time under its stage", async () => {
    const clock = useClock();
    const timing = new RequestTiming();

    const result = await runWithRequestTiming(timing, async () =>
      timeStage("membership", async () => {
        clock.advance(12.5);
        return "member";
      }),
    );

    expect(result).toBe("member");
    expect(timing.stages.get("membership")).toEqual({ count: 1, ms: 12.5 });
  });

  it("records work that rejects, then rejects with its error", async () => {
    const clock = useClock();
    const timing = new RequestTiming();
    const failure = new Error("durable object unavailable");

    await expect(
      runWithRequestTiming(timing, async () =>
        timeStage("ratelimit", async () => {
          clock.advance(7);
          throw failure;
        }),
      ),
    ).rejects.toBe(failure);

    expect(timing.stages.get("ratelimit")).toEqual({ count: 1, ms: 7 });
  });

  it("keeps concurrent requests' timings apart", async () => {
    const first = new RequestTiming();
    const second = new RequestTiming();

    await Promise.all([
      runWithRequestTiming(first, async () => timeStage("session", async () => null)),
      runWithRequestTiming(second, async () => {
        await timeStage("membership", async () => null);
        await timeStage("membership", async () => null);
      }),
    ]);

    expect([...first.stages.keys()]).toEqual(["session"]);
    expect(second.stages.get("membership")?.count).toBe(2);
  });
});
