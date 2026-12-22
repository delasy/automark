import { httpStatus } from "@automark/shared/constants";
import type {
  D1Database,
  DurableObjectId,
  DurableObjectNamespace,
  DurableObjectState,
  DurableObjectStub,
  ExecutionContext,
  RateLimit,
} from "@cloudflare/workers-types";
import { vi } from "vitest";
import { mockDeep } from "vitest-mock-extended";
import type { WorkerBindings } from "../../src/bindings.js";

export interface DurableObjectCall {
  action: string;
  init: unknown;
  name: string;
  namespace: string;
}

export interface RateLimitCall {
  binding: string;
  key: string;
  success: boolean;
}

export const durableObjectCalls: DurableObjectCall[] = [];
export const rateLimitCalls: RateLimitCall[] = [];
export const waitUntilPromises: Array<Promise<unknown>> = [];

type Responder = (call: DurableObjectCall, init: unknown) => unknown;

const responders = new Map<string, Responder>();

export function respondWith(namespace: string, action: string, responder: Responder): void {
  responders.set(`${namespace}:${action}`, responder);
}

const rateLimitHits = new Map<string, number[]>();

export function resetRateLimitFakes(): void {
  rateLimitHits.clear();
  rateLimitCalls.length = 0;
}

export function resetCloudflareFakes(): void {
  durableObjectCalls.length = 0;
  rateLimitCalls.length = 0;
  waitUntilPromises.length = 0;
  rateLimitHits.clear();
  responders.clear();
  waitUntilThrows.value = false;
}

export async function settleBackgroundWork(): Promise<void> {
  while (waitUntilPromises.length > 0) {
    await Promise.all(waitUntilPromises.splice(0));
  }
}

export async function drainBackground(): Promise<void> {
  await settleBackgroundWork();
  await settleBackgroundWork();
}

export const waitUntilThrows = { value: false };

function namespaceStub(namespace: string, name: string): DurableObjectStub {
  const stub = mockDeep<DurableObjectStub>();

  Object.defineProperty(stub, "fetch", {
    value: vi.fn(async (url: string | URL | { url: string }, init?: unknown) => {
      const href = typeof url === "string" || url instanceof URL ? url : url.url;
      const action = new URL(href).pathname.replace(/^\//, "");
      const call: DurableObjectCall = { action, init, name, namespace };

      durableObjectCalls.push(call);

      const responder =
        responders.get(`${namespace}:${action}`) ?? responders.get(`${namespace}:*`);
      const body = responder === undefined ? {} : await responder(call, init);

      if (body instanceof Response) {
        return body;
      }

      return new Response(JSON.stringify(body ?? {}), {
        headers: { "content-type": "application/json" },
        status: httpStatus.OK,
      });
    }),
  });

  return stub;
}

function fakeNamespace(namespaceName: string): DurableObjectNamespace {
  const namespace = mockDeep<DurableObjectNamespace>();
  const names = new WeakMap<DurableObjectId, string>();

  namespace.idFromName.mockImplementation((name: string) => {
    const id = mockDeep<DurableObjectId>();
    names.set(id, name);
    return id;
  });

  namespace.get.mockImplementation((id: DurableObjectId) =>
    namespaceStub(namespaceName, names.get(id) ?? id.name ?? id.toString()),
  );

  return namespace;
}

function fakeRateLimit(binding: string, limit: number, periodSeconds: number): RateLimit {
  return {
    limit: async ({ key }: { key: string }) => {
      const now = Date.now();
      const hitKey = `${binding}:${key}`;
      const hits = (rateLimitHits.get(hitKey) ?? []).filter(
        (at) => at > now - periodSeconds * 1000,
      );

      hits.push(now);
      rateLimitHits.set(hitKey, hits);

      const success = hits.length <= limit;
      rateLimitCalls.push({ binding, key, success });
      return { success };
    },
  };
}

export const env: WorkerBindings = {
  CLAIMS: fakeNamespace("CLAIMS"),
  DB: mockDeep<D1Database>(),
  RATE_LIMITER: fakeNamespace("RATE_LIMITER"),
  RATE_LIMIT_10_PER_10S: fakeRateLimit("RATE_LIMIT_10_PER_10S", 10, 10),
  RATE_LIMIT_50_PER_10S: fakeRateLimit("RATE_LIMIT_50_PER_10S", 50, 10),
  RATE_LIMIT_60_PER_10S: fakeRateLimit("RATE_LIMIT_60_PER_10S", 60, 10),
  RATE_LIMIT_120_PER_10S: fakeRateLimit("RATE_LIMIT_120_PER_10S", 120, 10),
  RATE_LIMIT_10_PER_60S: fakeRateLimit("RATE_LIMIT_10_PER_60S", 10, 60),
  RATE_LIMIT_30_PER_60S: fakeRateLimit("RATE_LIMIT_30_PER_60S", 30, 60),
  RATE_LIMIT_60_PER_60S: fakeRateLimit("RATE_LIMIT_60_PER_60S", 60, 60),
};

export function waitUntil(promise: Promise<unknown>): void {
  if (waitUntilThrows.value) {
    throw new Error("no invocation context");
  }

  waitUntilPromises.push(promise);
}

export function executionContext(): ExecutionContext {
  const ctx = mockDeep<ExecutionContext>();

  ctx.waitUntil.mockImplementation(waitUntil);
  return ctx;
}

export class DurableObject<E = unknown> {
  protected ctx: DurableObjectState;

  protected env: E;

  public constructor(ctx: DurableObjectState, env: E) {
    this.ctx = ctx;
    this.env = env;
  }
}
