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
