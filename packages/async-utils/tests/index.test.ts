import { getEventListeners } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import {
  ABORTED,
  markHandled,
  once,
  onceRefreshable,
  onceRefreshableByKey,
  onceWithStaleTtl,
  onceWithTtl,
  settledValue,
  timeoutSignal,
  untilAborted,
  type Expiring,
} from "../src/index.js";

async function afterRejectionCheck(): Promise<void> {
  await new Promise((resolve) => {
    setImmediate(resolve);
  });
  await new Promise((resolve) => {
    setImmediate(resolve);
  });
}

describe("once", () => {
  it("does not invoke the factory until the getter is first called", () => {
    const factory = vi.fn(async () => "value");

    once(factory);

    expect(factory).not.toHaveBeenCalled();
  });

  it("invokes the factory once and returns the cached result across sequential calls", async () => {
    const factory = vi.fn(async () => "value");
    const getter = once(factory);

    await expect(getter()).resolves.toBe("value");
    await expect(getter()).resolves.toBe("value");
    await expect(getter()).resolves.toBe("value");

    expect(factory).toHaveBeenCalledTimes(1);
  });

  it("shares a single in-flight promise across concurrent calls", async () => {
    let resolveFactory: (value: string) => void = () => {};
    const factory = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          resolveFactory = resolve;
        }),
    );
    const getter = once(factory);

    const results = Promise.all([getter(), getter(), getter()]);

    resolveFactory("value");

    await expect(results).resolves.toEqual(["value", "value", "value"]);
    expect(factory).toHaveBeenCalledTimes(1);
  });

  it("does not cache a rejected promise and retries the factory on the next call", async () => {
    const factory = vi.fn(async () => {
      throw new Error("boom");
    });
    const getter = once(factory);

    await expect(getter()).rejects.toThrow("boom");
    await expect(getter()).rejects.toThrow("boom");

    expect(factory).toHaveBeenCalledTimes(2);
  });

  it("memoizes the fulfilled value once the factory recovers after a rejection", async () => {
    let attempt = 0;
    const factory = vi.fn(async () => {
      attempt += 1;

      if (attempt === 1) {
        throw new Error("transient");
      }

      return `value-${attempt}`;
    });
    const getter = once(factory);

    await expect(getter()).rejects.toThrow("transient");
    await expect(getter()).resolves.toBe("value-2");
    await expect(getter()).resolves.toBe("value-2");

    expect(factory).toHaveBeenCalledTimes(2);
  });

  it("shares one in-flight promise even while the factory is rejecting", async () => {
    let rejectFactory: (err: Error) => void = () => {};
    const factory = vi.fn(
      () =>
        new Promise<string>((_resolve, reject) => {
          rejectFactory = reject;
        }),
    );
    const getter = once(factory);

    const first = getter();
    const second = getter();

    rejectFactory(new Error("shared-boom"));

    await expect(first).rejects.toThrow("shared-boom");
    await expect(second).rejects.toThrow("shared-boom");
    expect(factory).toHaveBeenCalledTimes(1);
  });
});

describe("onceRefreshable", () => {
  it("invokes the factory once with forceRefresh=false and caches the result", async () => {
    const factory = vi.fn(async (forceRefresh: boolean) => (forceRefresh ? "fresh" : "cached"));
    const getter = onceRefreshable(factory);

    await expect(getter()).resolves.toBe("cached");
    await expect(getter(false)).resolves.toBe("cached");

    expect(factory).toHaveBeenCalledTimes(1);
    expect(factory).toHaveBeenCalledWith(false);
  });

  it("re-invokes the factory with forceRefresh=true and replaces the cache", async () => {
    let calls = 0;
    const factory = vi.fn(async (forceRefresh: boolean) => {
      calls += 1;
      return `${forceRefresh ? "fresh" : "cached"}-${calls}`;
    });
    const getter = onceRefreshable(factory);

    await expect(getter()).resolves.toBe("cached-1");
    await expect(getter(true)).resolves.toBe("fresh-2");
    await expect(getter()).resolves.toBe("fresh-2");

    expect(factory).toHaveBeenCalledTimes(2);
    expect(factory).toHaveBeenNthCalledWith(1, false);
    expect(factory).toHaveBeenNthCalledWith(2, true);
  });

  it("shares a single in-flight promise across concurrent non-refresh calls", async () => {
    let resolveFactory: (value: string) => void = () => {};
    const factory = vi.fn(
      (_forceRefresh: boolean) =>
        new Promise<string>((resolve) => {
          resolveFactory = resolve;
        }),
    );
    const getter = onceRefreshable(factory);

    const results = Promise.all([getter(), getter(), getter()]);

    resolveFactory("value");

    await expect(results).resolves.toEqual(["value", "value", "value"]);
    expect(factory).toHaveBeenCalledTimes(1);
  });

  it("clears to null when nothing is cached yet", () => {
    const getter = onceRefreshable(async () => "value");

    expect(getter.clear()).toBeNull();
  });

  it("clears by handing back the cached promise, so the next call runs the factory again", async () => {
    let calls = 0;
    const factory = vi.fn(async () => {
      calls += 1;
      return `value-${calls}`;
    });
    const getter = onceRefreshable(factory);
    const first = getter();

    expect(getter.clear()).toBe(first);
    await expect(getter()).resolves.toBe("value-2");
    expect(getter.clear()).not.toBeNull();
    expect(getter.clear()).toBeNull();
    expect(factory).toHaveBeenCalledTimes(2);
  });
});

describe("onceRefreshableByKey", () => {
  const STALE = "stale";

  function counting(results: readonly string[]) {
    let calls = 0;
    return vi.fn(async () => {
      const result = results[Math.min(calls, results.length - 1)] ?? STALE;
      calls += 1;
      return result;
    });
  }

  it("runs a key's factory once, sharing it across concurrent and later calls on that key", async () => {
    const pending = Promise.withResolvers<string>();
    const factory = vi.fn(() => pending.promise);
    const get = onceRefreshableByKey<string>(() => false);

    const results = Promise.all([get("a", factory), get("a", factory), get("a", factory)]);
    pending.resolve("value");

    await expect(results).resolves.toEqual(["value", "value", "value"]);
    await expect(get("a", factory)).resolves.toBe("value");
    expect(factory).toHaveBeenCalledOnce();
  });

  it("runs each key's own factory, keeping the first factory a held key was given", async () => {
    const get = onceRefreshableByKey<string>(() => false);

    await expect(get("a", async () => "a-first")).resolves.toBe("a-first");
    await expect(get("b", async () => "b-first")).resolves.toBe("b-first");
    await expect(get("a", async () => "a-second")).resolves.toBe("a-first");
  });

  it("runs the key's factory again once needsRefresh flags its result, handing it the key", async () => {
    const factory = counting([STALE, "fresh"]);
    const needsRefresh = vi.fn((result: string, _key: string) => result === STALE);
    const get = onceRefreshableByKey(needsRefresh);

    await expect(get("a", factory)).resolves.toBe("fresh");
    await expect(get("a", factory)).resolves.toBe("fresh");

    expect(factory).toHaveBeenCalledTimes(2);
    expect(needsRefresh).toHaveBeenCalledWith(STALE, "a");
  });

  it("runs one refresh for concurrent calls that all got the flagged result", async () => {
    const factory = counting([STALE, "fresh"]);
    const get = onceRefreshableByKey<string>((result) => result === STALE);

    const results = await Promise.all([get("a", factory), get("a", factory), get("a", factory)]);

    expect(results).toEqual(["fresh", "fresh", "fresh"]);
    expect(factory).toHaveBeenCalledTimes(2);
  });

  it("refreshes at most once per call, handing back the refresh even when it is flagged too", async () => {
    const factory = counting([STALE, STALE, "fresh"]);
    const get = onceRefreshableByKey<string>((result) => result === STALE);

    await expect(get("a", factory)).resolves.toBe(STALE);
    expect(factory).toHaveBeenCalledTimes(2);
  });
});

describe("onceWithTtl", () => {
  const TTL_MS = 1_000;

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-07-29T00:00:00.000Z") });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("produces the value on the first read and holds it for the rest of the ttl", async () => {
    const factory = vi.fn(async () => "value");
    const read = onceWithTtl(factory, TTL_MS);

    await expect(read()).resolves.toEqual({ value: "value", cached: false });

    vi.advanceTimersByTime(TTL_MS - 1);

    await expect(read()).resolves.toEqual({ value: "value", cached: true });
    expect(factory).toHaveBeenCalledTimes(1);
  });

  it("produces the value again once the ttl has lapsed", async () => {
    let calls = 0;
    const factory = vi.fn(async () => {
      calls += 1;
      return `value-${calls}`;
    });
    const read = onceWithTtl(factory, TTL_MS);

    await expect(read()).resolves.toEqual({ value: "value-1", cached: false });

    vi.advanceTimersByTime(TTL_MS);

    await expect(read()).resolves.toEqual({ value: "value-2", cached: false });
    expect(factory).toHaveBeenCalledTimes(2);
  });

  it("shares one in-flight factory call across concurrent reads", async () => {
    let resolveFactory: (value: string) => void = () => {};
    const factory = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          resolveFactory = resolve;
        }),
    );
    const read = onceWithTtl(factory, TTL_MS);

    const results = Promise.all([read(), read(), read()]);

    resolveFactory("value");

    await expect(results).resolves.toEqual([
      { value: "value", cached: false },
      { value: "value", cached: false },
      { value: "value", cached: false },
    ]);
    expect(factory).toHaveBeenCalledTimes(1);
  });

  it("never holds a rejection and produces again on the next read", async () => {
    let attempt = 0;
    const factory = vi.fn(async () => {
      attempt += 1;

      if (attempt === 1) {
        throw new Error("boom");
      }

      return `value-${attempt}`;
    });
    const read = onceWithTtl(factory, TTL_MS);

    await expect(read()).rejects.toThrow("boom");
    await expect(read()).resolves.toEqual({ value: "value-2", cached: false });
    await expect(read()).resolves.toEqual({ value: "value-2", cached: true });
    expect(factory).toHaveBeenCalledTimes(2);
  });

  it("produces a new value on forceRefresh while the held one is still live", async () => {
    let calls = 0;
    const factory = vi.fn(async () => {
      calls += 1;
      return `value-${calls}`;
    });
    const read = onceWithTtl(factory, TTL_MS);

    await expect(read()).resolves.toEqual({ value: "value-1", cached: false });
    await expect(read(true)).resolves.toEqual({ value: "value-2", cached: false });
    await expect(read()).resolves.toEqual({ value: "value-2", cached: true });
    expect(factory).toHaveBeenCalledTimes(2);
  });

  it("joins the in-flight call on forceRefresh instead of starting a second one", async () => {
    let resolveFactory: (value: string) => void = () => {};
    const factory = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          resolveFactory = resolve;
        }),
    );
    const read = onceWithTtl(factory, TTL_MS);

    const results = Promise.all([read(), read(true)]);

    resolveFactory("value");

    await expect(results).resolves.toEqual([
      { value: "value", cached: false },
      { value: "value", cached: false },
    ]);
    expect(factory).toHaveBeenCalledTimes(1);
  });
});

interface BackgroundRefreshes {
  refreshes: Array<Promise<string>>;
  inBackground: (refresh: Promise<string>) => void;
}

describe("onceWithStaleTtl", () => {
  const TTL_MS = 1_000;

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-07-29T00:00:00.000Z") });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function counting(ttlMs: (call: number) => number = () => TTL_MS) {
    let calls = 0;

    return vi.fn(async (_previous: string | undefined) => {
      calls += 1;
      return { value: `value-${calls}`, ttlMs: ttlMs(calls) };
    });
  }

  function collector(): BackgroundRefreshes {
    const refreshes: Array<Promise<string>> = [];
    return { refreshes, inBackground: (refresh) => refreshes.push(refresh) };
  }

  it("produces the value on the first read and holds it for the rest of its ttl", async () => {
    const factory = counting();
    const { refreshes, inBackground } = collector();
    const read = onceWithStaleTtl(factory, inBackground);

    await expect(read()).resolves.toBe("value-1");
    vi.advanceTimersByTime(TTL_MS - 1);

    await expect(read()).resolves.toBe("value-1");
    expect(factory).toHaveBeenCalledTimes(1);
    expect(refreshes).toEqual([]);
  });

  it("answers a lapsed read with the held value and refreshes it in the background from that value", async () => {
    const factory = counting();
    const { refreshes, inBackground } = collector();
    const read = onceWithStaleTtl(factory, inBackground);

    await read();
    vi.advanceTimersByTime(TTL_MS);

    await expect(read()).resolves.toBe("value-1");
    expect(refreshes).toHaveLength(1);
    await expect(refreshes[0]).resolves.toBe("value-2");
    expect(factory).toHaveBeenLastCalledWith("value-1");
    await expect(read()).resolves.toBe("value-2");
  });

  it("holds each value for the ttl the factory gave it", async () => {
    const factory = counting((call) => (call === 1 ? TTL_MS / 10 : TTL_MS));
    const { refreshes, inBackground } = collector();
    const read = onceWithStaleTtl(factory, inBackground);

    await read();
    vi.advanceTimersByTime(TTL_MS / 10);
    await read();

    expect(refreshes).toHaveLength(1);
  });

  it("starts one background refresh for lapsed reads made while it runs", async () => {
    const factory = counting();
    const { refreshes, inBackground } = collector();
    const read = onceWithStaleTtl(factory, inBackground);

    await read();
    vi.advanceTimersByTime(TTL_MS);

    await expect(Promise.all([read(), read()])).resolves.toEqual(["value-1", "value-1"]);
    await Promise.all(refreshes);
    expect(refreshes).toHaveLength(1);
    expect(factory).toHaveBeenCalledTimes(2);
  });

  it("shares one in-flight factory call across concurrent first reads", async () => {
    const { promise, resolve } = Promise.withResolvers<Expiring<string>>();
    const factory = vi.fn(async () => promise);
    const read = onceWithStaleTtl(factory, collector().inBackground);

    const results = Promise.all([read(), read(), read()]);
    resolve({ value: "value", ttlMs: TTL_MS });

    await expect(results).resolves.toEqual(["value", "value", "value"]);
    expect(factory).toHaveBeenCalledTimes(1);
  });

  it("never holds a first read's rejection and produces again on the next read", async () => {
    const factory = vi
      .fn<(previous: string | undefined) => Promise<Expiring<string>>>()
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValue({ value: "value", ttlMs: TTL_MS });
    const read = onceWithStaleTtl(factory, collector().inBackground);

    await expect(read()).rejects.toThrow("boom");
    await expect(read()).resolves.toBe("value");
    expect(factory).toHaveBeenCalledTimes(2);
  });
});

describe("markHandled", () => {
  it("hands back the promise it was given", () => {
    const promise = Promise.resolve("value");

    expect(markHandled(promise)).toBe(promise);
  });

  it("still resolves to the value for whoever awaits it", async () => {
    await expect(markHandled(Promise.resolve("value"))).resolves.toBe("value");
  });

  it("raises no unhandled rejection for a rejection nobody awaits yet", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);

    try {
      void markHandled(Promise.reject(new Error("gate read failed")));
      await afterRejectionCheck();

      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off("unhandledRejection", unhandled);
    }
  });

  it("still rejects with the same error for whoever awaits it later", async () => {
    const failure = new Error("gate read failed");
    const promise = markHandled(Promise.reject(failure));
    await afterRejectionCheck();

    await expect(promise).rejects.toBe(failure);
  });
});

describe("untilAborted", () => {
  it("resolves with the work's value", async () => {
    await expect(untilAborted(Promise.resolve(7), new AbortController().signal)).resolves.toBe(7);
  });

  it("gives up at once on a signal that already fired", async () => {
    await expect(
      untilAborted(new Promise<never>(() => undefined), AbortSignal.abort()),
    ).resolves.toBe(ABORTED);
  });

  it("gives up when the signal fires while the work is pending", async () => {
    const abort = new AbortController();
    const waited = untilAborted(new Promise<never>(() => undefined), abort.signal);

    abort.abort();

    await expect(waited).resolves.toBe(ABORTED);
  });

  it("passes the work's own rejection through", async () => {
    const failure = new Error("the sign-in broke");

    await expect(untilAborted(Promise.reject(failure), new AbortController().signal)).rejects.toBe(
      failure,
    );
  });

  it("waits for the work alone when there is no signal", async () => {
    await expect(untilAborted(Promise.resolve(7), undefined)).resolves.toBe(7);
  });

  it.each([
    { outcome: "resolves", work: () => Promise.resolve(7) },
    { outcome: "rejects", work: () => Promise.reject(new Error("the sign-in broke")) },
  ])("leaves no abort listener on the signal once the work $outcome", async ({ work }) => {
    const abort = new AbortController();

    await Promise.allSettled([untilAborted(work(), abort.signal)]);

    expect(getEventListeners(abort.signal, "abort")).toEqual([]);
  });
});

describe("timeoutSignal", () => {
  const TIMEOUT_MS = 5_000;
  const timedOut = new DOMException("The operation timed out.", "TimeoutError");
  let deadline: AbortController;
  let timeout: MockInstance<typeof AbortSignal.timeout>;

  beforeEach(() => {
    deadline = new AbortController();
    timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(deadline.signal);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("aborts with a timeout once the given time is up", () => {
    const signal = timeoutSignal(TIMEOUT_MS);

    expect(signal.aborted).toBe(false);
    deadline.abort(timedOut);

    expect(signal.reason).toBe(timedOut);
    expect(timeout).toHaveBeenCalledExactlyOnceWith(TIMEOUT_MS);
  });

  it("aborts with the caller's reason when the caller stops first", () => {
    const caller = new AbortController();
    const stopped = new Error("Automark stopped this turn");
    const signal = timeoutSignal(TIMEOUT_MS, caller.signal);

    expect(signal.aborted).toBe(false);
    caller.abort(stopped);

    expect(signal.reason).toBe(stopped);
  });

  it("still times out when the caller never stops", () => {
    const signal = timeoutSignal(TIMEOUT_MS, new AbortController().signal);

    deadline.abort(timedOut);

    expect(signal.reason).toBe(timedOut);
  });
});

describe("settledValue", () => {
  it("returns a fulfilled result's value", async () => {
    const [result] = await Promise.allSettled([Promise.resolve(7)]);

    expect(settledValue(result)).toBe(7);
  });

  it("throws a rejected result's own reason", async () => {
    const failure = new Error("the branch read failed");
    const [result] = await Promise.allSettled([Promise.reject(failure)]);

    expect(() => settledValue(result)).toThrow(failure);
  });
});
