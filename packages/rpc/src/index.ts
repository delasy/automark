import type { AppType } from "@automark/api/app-type";
import { hc } from "hono/client";

export type { AppType } from "@automark/api/app-type";
export type { ClientResponse } from "hono/client";
export type { SuccessStatusCode } from "hono/utils/http-status";

export type RpcClient = ReturnType<typeof hc<AppType>>;

export type RpcFetch = typeof fetch;

export interface CreateClientOptions {
  cookie?: string | null;
  fetch?: RpcFetch;
  headers?: Record<string, string>;
}

export function createClient(baseUrl: string, options: CreateClientOptions = {}): RpcClient {
  const baseHeaders: Record<string, string> = { ...options.headers };

  if (options.cookie) {
    baseHeaders["cookie"] = options.cookie;
  }

  return hc<AppType>(baseUrl, {
    ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
    headers: baseHeaders,
    init: {
      credentials: "include",
    },
  });
}
