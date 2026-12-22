import type { DurableObjectState } from "@cloudflare/workers-types";
import type { WorkerBindings } from "../../src/bindings.js";
import { env, respondWith, type DurableObjectCall } from "./cloudflare-workers.js";
import { fakeDurableObjectState } from "./durable-object-state.js";

interface DurableObjectInstance {
  fetch: (request: Request) => Promise<Response>;
}

interface DurableObjectClass {
  new (ctx: DurableObjectState, env: WorkerBindings): DurableObjectInstance;
}

const NAMESPACE_LOADERS: Record<string, () => Promise<DurableObjectClass>> = {
  CLAIMS: async () => (await import("@automark/state-worker")).ClaimsDO,
  RATE_LIMITER: async () => (await import("@automark/state-worker")).RateLimiterDO,
};

const served = new Map<string, Promise<DurableObjectInstance>>();
const inputGates = new Map<string, Promise<unknown>>();

function servedObject(
  key: string,
  load: () => Promise<DurableObjectClass>,
): Promise<DurableObjectInstance> {
  const existing = served.get(key);

  if (existing !== undefined) {
    return existing;
  }

  const instance = load().then((ObjectClass) => new ObjectClass(fakeDurableObjectState().ctx, env));
  served.set(key, instance);

  return instance;
}

function oneAtATime(key: string, run: () => Promise<Response>): Promise<Response> {
  const turn = (inputGates.get(key) ?? Promise.resolve()).then(run);
  inputGates.set(key, Promise.allSettled([turn]));

  return turn;
}

export function serveDurableObjects(): void {
  served.clear();
  inputGates.clear();

  for (const [namespace, load] of Object.entries(NAMESPACE_LOADERS)) {
    respondWith(namespace, "*", async (call: DurableObjectCall, init: unknown) => {
      const key = `${namespace}:${call.name}`;

      return oneAtATime(key, async () =>
        (await servedObject(key, load)).fetch(
          new Request(`https://durable-object.invalid/${call.action}`, init as RequestInit),
        ),
      );
    });
  }
}
