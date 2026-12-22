import * as z from "zod";
import { httpStatus } from "../constants/http-status.constant.js";

export interface DurableObjectFetchStub {
  fetch(input: string | URL, init?: RequestInit): Promise<Response>;
}

export const DURABLE_OBJECT_ORIGIN = "https://durable-object.invalid";

export class DurableObjectCallError extends Error {
  public constructor(action: string, detail: string) {
    super(`Durable Object action "${action}" ${detail}`);
    this.name = "DurableObjectCallError";
  }
}

export async function callDurableObject<S extends z.ZodType>(
  stub: DurableObjectFetchStub,
  action: string,
  payload: unknown,
  schema: S,
  timeoutMs?: number,
): Promise<z.infer<S>> {
  const response = await stub.fetch(`${DURABLE_OBJECT_ORIGIN}/${action}`, {
    body: JSON.stringify(payload ?? {}),
    headers: { "content-type": "application/json" },
    method: "POST",
    ...(timeoutMs === undefined ? {} : { signal: AbortSignal.timeout(timeoutMs) }),
  });

  if (!response.ok) {
    throw new DurableObjectCallError(action, `failed with status ${String(response.status)}`);
  }

  const parsed = schema.safeParse(await response.json());

  if (!parsed.success) {
    throw new DurableObjectCallError(action, "returned an unexpected body");
  }

  return parsed.data;
}

export const EmptyReplySchema = z.object({});

export function durableObjectAction(request: Request): string {
  return new URL(request.url).pathname.replace(/^\//, "");
}

export function durableObjectReply(body: unknown): Response {
  return new Response(JSON.stringify(body ?? {}), {
    headers: { "content-type": "application/json" },
    status: httpStatus.OK,
  });
}

export function durableObjectUnknownAction(action: string): Response {
  return new Response(JSON.stringify({ action, error: "unknown_action" }), {
    headers: { "content-type": "application/json" },
    status: httpStatus.NOT_FOUND,
  });
}

export async function durableObjectPayload<S extends z.ZodType>(
  request: Request,
  schema: S,
): Promise<z.infer<S>> {
  const parsed = schema.safeParse(await request.json());

  if (!parsed.success) {
    throw new DurableObjectCallError(durableObjectAction(request), "received an invalid payload");
  }

  return parsed.data;
}
