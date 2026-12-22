import type { DurableObjectListOptions, DurableObjectState } from "@cloudflare/workers-types";
import { vi } from "vitest";
import { mockDeep } from "vitest-mock-extended";

const STORAGE_KEYS_PER_CALL = 128;

export interface FakeDurableObjectState {
  alarmAt: number | null;
  ctx: DurableObjectState;
  storage: Map<string, unknown>;
}

export function fakeDurableObjectState(): FakeDurableObjectState {
  const storage = new Map<string, unknown>();
  const ctx = mockDeep<DurableObjectState>();

  const state: FakeDurableObjectState = {
    alarmAt: null,
    ctx,
    storage,
  };

  Object.defineProperty(ctx.storage, "delete", {
    value: vi.fn(async (key: string | string[]) => {
      if (typeof key === "string") {
        return storage.delete(key);
      }

      if (key.length > STORAGE_KEYS_PER_CALL) {
        throw new RangeError(
          `A storage call named ${String(key.length)} keys; the limit is ${String(STORAGE_KEYS_PER_CALL)}`,
        );
      }

      let count = 0;
      for (const entry of key) {
        count += storage.delete(entry) ? 1 : 0;
      }
      return count;
    }),
  });
  ctx.storage.deleteAll.mockImplementation(async () => {
    storage.clear();
  });
  Object.defineProperty(ctx.storage, "get", {
    value: vi.fn(async (key: string) => storage.get(key)),
  });
  ctx.storage.getAlarm.mockImplementation(async () => state.alarmAt);
  Object.defineProperty(ctx.storage, "list", {
    value: vi.fn(async (options: DurableObjectListOptions = {}) => {
      const { prefix } = options;

      return new Map(
        [...storage]
          .filter(([key]) => prefix === undefined || key.startsWith(prefix))
          .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0)),
      );
    }),
  });
  Object.defineProperty(ctx.storage, "put", {
    value: vi.fn(async (key: string, value: unknown) => {
      storage.set(key, value);
    }),
  });
  ctx.storage.setAlarm.mockImplementation(async (scheduledTime: number | Date) => {
    state.alarmAt = typeof scheduledTime === "number" ? scheduledTime : scheduledTime.getTime();
  });

  return state;
}
