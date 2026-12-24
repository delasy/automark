import type {
  D1Database,
  DurableObjectNamespace,
  DurableObjectStub,
  Queue,
  RateLimit,
  AbortSignal as WorkerAbortSignal,
} from "@cloudflare/workers-types";
import type { DurableObjectFetchStub } from "@huglead/shared/utils";
import { env as workerEnv } from "cloudflare:workers";
import * as z from "zod";
import type { EngineMessage } from "./engine/messages.js";
import { timeStage, type DurableObjectCallStage } from "./lib/request-timing.js";

export const RATE_LIMIT_BINDING_NAMES = [
  "RATE_LIMIT_10_PER_10S",
  "RATE_LIMIT_50_PER_10S",
  "RATE_LIMIT_60_PER_10S",
  "RATE_LIMIT_120_PER_10S",
  "RATE_LIMIT_10_PER_60S",
  "RATE_LIMIT_30_PER_60S",
  "RATE_LIMIT_60_PER_60S",
] as const;

export type RateLimitBindingName = (typeof RATE_LIMIT_BINDING_NAMES)[number];

export interface WorkerBindings extends Record<RateLimitBindingName, RateLimit> {
  CLAIMS: DurableObjectNamespace;
  DB: D1Database;
  JOBS: Queue<EngineMessage>;
  RATE_LIMITER: DurableObjectNamespace;
}

export const bindings: WorkerBindings = workerEnv;

const WorkerAbortSignalSchema = z.custom<WorkerAbortSignal>(
  (value) => value instanceof AbortSignal,
);

function stubBody(body: RequestInit["body"]): string | undefined {
  if (body === undefined || body === null) {
    return undefined;
  }

  if (typeof body !== "string") {
    throw new TypeError("Durable Object calls must send a string body");
  }

  return body;
}

async function forward(
  stub: DurableObjectStub,
  input: string | URL,
  init: RequestInit | undefined,
): Promise<Response> {
  const response = await stub.fetch(String(input), {
    body: stubBody(init?.body),
    headers: Object.fromEntries(new Headers(init?.headers)),
    method: init?.method,
    ...(init?.signal ? { signal: WorkerAbortSignalSchema.parse(init.signal) } : {}),
  });

  if (!(response instanceof Response)) {
    throw new TypeError("Durable Object stub answered with a non-Response");
  }

  return response;
}

export function durableObject(
  namespace: DurableObjectNamespace,
  name: string,
  stage: DurableObjectCallStage = "do",
): DurableObjectFetchStub {
  const stub = namespace.get(namespace.idFromName(name));

  return {
    fetch: async (input, init) => timeStage(stage, async () => forward(stub, input, init)),
  };
}
