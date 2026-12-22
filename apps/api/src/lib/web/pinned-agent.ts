import { httpStatus } from "@automark/shared/constants";
import type { LookupAddress } from "node:dns";
import type { IncomingMessage } from "node:http";
import { Agent, request as httpsRequest } from "node:https";
import { isIP, type LookupFunction } from "node:net";
import { Readable } from "node:stream";
import { isRedirect } from "../http-status.js";

export interface PinnedHeaders {
  get: (name: string) => string | null;
}

export interface PinnedResponse {
  ok: boolean;
  status: number;
  headers: PinnedHeaders;
  body: ReadableStream<Uint8Array> | null;
}

export interface PinnedFetchInit {
  signal: AbortSignal;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
}

export interface PinnedAgent {
  fetch: (url: string, init: PinnedFetchInit) => Promise<PinnedResponse>;
  pin: (hostname: string, addresses: readonly LookupAddress[]) => void;
  release: () => Promise<void>;
}

export function redirectTarget(response: PinnedResponse, base: URL): string | null {
  if (!isRedirect(response.status)) {
    return null;
  }

  const location = response.headers.get("location");

  if (location === null) {
    return null;
  }

  try {
    return new URL(location, base).toString();
  } catch {
    return null;
  }
}

function requestedFamily(family: number | "IPv4" | "IPv6" | undefined): number {
  if (family === 4 || family === "IPv4") {
    return 4;
  }

  if (family === 6 || family === "IPv6") {
    return 6;
  }

  return 0;
}

function buildLookup(pinned: Map<string, readonly LookupAddress[]>): LookupFunction {
  return (hostname, options, callback) => {
    const family = requestedFamily(options.family);

    const matching = (pinned.get(hostname.toLowerCase()) ?? []).filter(
      (entry) => family === 0 || entry.family === family,
    );

    const first = matching[0];

    if (first === undefined) {
      callback(new Error(`host ${hostname} was not validated for this request`), "");
      return;
    }

    if (options.all === true) {
      callback(null, [...matching]);
      return;
    }

    callback(null, first.address, first.family);
  };
}

function pinnedHeaders(message: IncomingMessage): PinnedHeaders {
  return {
    get: (name) => {
      const value = message.headers[name.toLowerCase()];

      if (value === undefined) {
        return null;
      }

      return Array.isArray(value) ? value.join(", ") : value;
    },
  };
}

function pinnedResponse(message: IncomingMessage): PinnedResponse {
  const status = message.statusCode ?? 0;

  return {
    ok: status >= httpStatus.OK && status < httpStatus.MULTIPLE_CHOICES,
    status,
    headers: pinnedHeaders(message),
    body: Readable.toWeb(message),
  };
}

function requestHeaders(init: PinnedFetchInit): Record<string, string> {
  const headers: Record<string, string> = { "accept-encoding": "identity", ...init.headers };

  if (init.body !== undefined) {
    headers["content-length"] = String(Buffer.byteLength(init.body));
  }

  return headers;
}

function serverName(url: URL): string | undefined {
  const hostname = url.hostname.startsWith("[") ? url.hostname.slice(1, -1) : url.hostname;
  return isIP(hostname) === 0 ? hostname : undefined;
}

export interface CreatePinnedAgentOptions {
  keepAlive?: boolean;
}

export function createPinnedAgent(options: CreatePinnedAgentOptions = {}): PinnedAgent {
  const pinned = new Map<string, readonly LookupAddress[]>();
  const agent = new Agent({ keepAlive: options.keepAlive ?? false, lookup: buildLookup(pinned) });

  return {
    fetch: (url, init) =>
      new Promise<PinnedResponse>((resolve, reject) => {
        const target = new URL(url);
        target.username = "";
        target.password = "";

        const request = httpsRequest(
          target,
          {
            agent,
            auth: null,
            headers: requestHeaders(init),
            method: init.method ?? "GET",
            servername: serverName(target),
            signal: init.signal,
          },
          (message) => {
            resolve(pinnedResponse(message));
          },
        );

        request.on("error", reject);
        request.end(init.body);
      }),
    pin: (hostname, addresses) => {
      pinned.set(hostname.toLowerCase(), addresses);
    },
    release: async () => {
      agent.destroy();
    },
  };
}
