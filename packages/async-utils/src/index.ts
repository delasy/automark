export interface RefreshableGetter<T> {
  (forceRefresh?: boolean): Promise<T>;
  clear(): Promise<T> | null;
}

export function once<T>(factory: () => Promise<T>): () => Promise<T> {
  let cached: Promise<T> | null = null;

  return () => {
    if (cached === null) {
      cached = factory().catch((err: unknown) => {
        cached = null;
        throw err;
      });
    }

    return cached;
  };
}

export function onceRefreshable<T>(
  factory: (forceRefresh: boolean) => Promise<T>,
): RefreshableGetter<T> {
  let cached: Promise<T> | null = null;

  const get: RefreshableGetter<T> = (forceRefresh = false) => {
    if (forceRefresh || cached === null) {
      cached = factory(forceRefresh);
    }

    return cached;
  };

  get.clear = () => {
    const current = cached;
    cached = null;
    return current;
  };

  return get;
}

export type KeyedRefreshableGetter<T> = (key: string, factory: () => Promise<T>) => Promise<T>;

export function onceRefreshableByKey<T>(
  needsRefresh: (result: T, key: string) => boolean,
): KeyedRefreshableGetter<T> {
  const getters = new Map<string, RefreshableGetter<T>>();

  const getterFor = (key: string, factory: () => Promise<T>): RefreshableGetter<T> => {
    const held = getters.get(key);

    if (held !== undefined) {
      return held;
    }

    const getter = onceRefreshable(factory);
    getters.set(key, getter);
    return getter;
  };

  return async (key, factory) => {
    const get = getterFor(key, factory);
    const awaited = get();
    const result = await awaited;

    if (!needsRefresh(result, key)) {
      return result;
    }

    const latest = get();
    const nobodyRefreshed = latest === awaited;

    return nobodyRefreshed ? get(true) : latest;
  };
}

export function markHandled<T>(promise: Promise<T>): Promise<T> {
  void Promise.allSettled([promise]);
  return promise;
}

export interface TtlRead<T> {
  value: T;
  cached: boolean;
}

export type TtlReader<T> = (forceRefresh?: boolean) => Promise<TtlRead<T>>;

export function onceWithTtl<T>(factory: () => Promise<T>, ttlMs: number): TtlReader<T> {
  let held: { value: T; expiresAt: number } | null = null;
  let inFlight: Promise<T> | null = null;

  const produce = async (): Promise<T> => {
    const running = inFlight;

    if (running !== null) {
      return running;
    }

    const pending = factory();
    inFlight = pending;

    try {
      const value = await pending;
      held = { value, expiresAt: Date.now() + ttlMs };
      return value;
    } finally {
      inFlight = null;
    }
  };

  return async (forceRefresh = false) => {
    const current = held;

    if (!forceRefresh && current !== null && current.expiresAt > Date.now()) {
      return { value: current.value, cached: true };
    }

    return { value: await produce(), cached: false };
  };
}

export interface Expiring<T> {
  value: T;
  ttlMs: number;
}

interface HeldValue<T> {
  value: T;
  expiresAt: number;
}

export function onceWithStaleTtl<T>(
  factory: (previous: T | undefined) => Promise<Expiring<T>>,
  inBackground: (refresh: Promise<T>) => void,
): () => Promise<T> {
  let held: HeldValue<T> | null = null;
  let inFlight: Promise<Expiring<T>> | null = null;

  const produce = async (): Promise<T> => {
    const running = inFlight;

    if (running !== null) {
      return (await running).value;
    }

    const pending = factory(held?.value);
    inFlight = pending;

    try {
      const { value, ttlMs } = await pending;
      held = { value, expiresAt: Date.now() + ttlMs };
      return value;
    } finally {
      inFlight = null;
    }
  };

  return async () => {
    const current = held;

    if (current === null) {
      return produce();
    }

    if (current.expiresAt <= Date.now() && inFlight === null) {
      inBackground(produce());
    }

    return current.value;
  };
}

export const ABORTED: unique symbol = Symbol("aborted");

export async function untilAborted<T>(
  promise: Promise<T>,
  signal: AbortSignal | undefined,
): Promise<T | typeof ABORTED> {
  if (signal === undefined) {
    return promise;
  }

  if (signal.aborted) {
    return ABORTED;
  }

  const { promise: aborted, resolve } = Promise.withResolvers<typeof ABORTED>();
  const onAbort = (): void => {
    resolve(ABORTED);
  };

  signal.addEventListener("abort", onAbort, { once: true });

  try {
    return await Promise.race([promise, aborted]);
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
}

export function timeoutSignal(timeoutMs: number, signal?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs);
  return signal === undefined ? timeout : AbortSignal.any([timeout, signal]);
}

export function settledValue<T>(result: PromiseSettledResult<T>): T {
  if (result.status === "rejected") {
    throw result.reason;
  }

  return result.value;
}
