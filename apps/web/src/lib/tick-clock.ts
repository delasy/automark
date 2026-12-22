type Listener = () => void;

export interface TickClock {
  getServerSnapshot: () => number;
  getSnapshot: () => number;
  subscribe: (listener: Listener) => () => void;
}

export function createTickClock(intervalMs: number): TickClock {
  const listeners = new Set<Listener>();
  let intervalId: ReturnType<typeof setInterval> | null = null;
  let now = 0;

  function tick(): void {
    now = Date.now();
    listeners.forEach((listener) => listener());
  }

  function subscribe(listener: Listener): () => void {
    listeners.add(listener);

    if (intervalId === null) {
      now = Date.now();
      intervalId = setInterval(tick, intervalMs);
    }

    return () => {
      listeners.delete(listener);

      if (listeners.size === 0 && intervalId !== null) {
        clearInterval(intervalId);
        intervalId = null;
        now = 0;
      }
    };
  }

  function getSnapshot(): number {
    if (now === 0) {
      now = Date.now();
    }

    return now;
  }

  return { getServerSnapshot: () => 0, getSnapshot, subscribe };
}
