import { posthogConfig } from "../constants/analytics.constant.js";
import { httpStatus } from "../constants/http-status.constant.js";

const FORWARDED_REQUEST_HEADERS = ["content-encoding", "content-type", "user-agent"] as const;

const RETURNED_RESPONSE_HEADERS = [
  "cache-control",
  "content-type",
  "etag",
  "last-modified",
] as const;

const FORWARDED_METHODS: readonly string[] = ["GET", "POST"];

const MAX_BODY_BYTES = 8 * 1024 * 1024;

const PROJECT_CONFIG_PATH_PREFIX = "/array/";

function posthogPath(url: URL): string | null {
  if (!url.pathname.startsWith(`${posthogConfig.API_PATH}/`)) {
    return null;
  }

  return url.pathname.slice(posthogConfig.API_PATH.length);
}

function posthogUpstreamUrl(path: string, search: string): URL {
  const host = posthogConfig.ASSET_PATH_PREFIXES.some((prefix) => path.startsWith(prefix))
    ? posthogConfig.ASSETS_HOST
    : posthogConfig.INGEST_HOST;

  return new URL(`https://${host}${path}${search}`);
}

const NON_POSTHOG_PATH_PARTS: readonly string[] = ["//", "%", "\\"];

function isNonPosthogPath(path: string): boolean {
  return NON_POSTHOG_PATH_PARTS.some((part) => path.includes(part));
}

function isOtherProjectPath(path: string, key: string): boolean {
  return (
    path.startsWith(PROJECT_CONFIG_PATH_PREFIX) &&
    !path.startsWith(`${PROJECT_CONFIG_PATH_PREFIX}${key}/`)
  );
}

function copyHeaders(source: Headers, names: readonly string[]): Headers {
  const headers = new Headers();

  for (const name of names) {
    const value = source.get(name);

    if (value !== null) {
      headers.set(name, value);
    }
  }

  return headers;
}

function emptyResponse(status: number, headers: Record<string, string> = {}): Response {
  return new Response(null, { headers, status });
}

function isDeclaredTooLarge(request: Request): boolean {
  const declared = request.headers.get("content-length");

  return declared !== null && Number(declared) > MAX_BODY_BYTES;
}

async function readCappedBody(body: ReadableStream<Uint8Array>): Promise<ArrayBuffer | null> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  for (;;) {
    const { done, value } = await reader.read();

    if (done) {
      break;
    }

    total += value.byteLength;

    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }

    chunks.push(value);
  }

  const bytes = new Uint8Array(total);
  let offset = 0;

  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return bytes.buffer;
}

export async function forwardToPosthog(
  request: Request,
  key: string | undefined,
): Promise<Response | null> {
  const url = new URL(request.url);
  const path = posthogPath(url);

  if (path === null) {
    return null;
  }

  if (key === undefined || key === "" || isNonPosthogPath(path) || isOtherProjectPath(path, key)) {
    return emptyResponse(httpStatus.NOT_FOUND);
  }

  if (!FORWARDED_METHODS.includes(request.method)) {
    return emptyResponse(httpStatus.METHOD_NOT_ALLOWED, { allow: FORWARDED_METHODS.join(", ") });
  }

  if (isDeclaredTooLarge(request)) {
    return emptyResponse(httpStatus.CONTENT_TOO_LARGE);
  }

  const headers = copyHeaders(request.headers, FORWARDED_REQUEST_HEADERS);
  const clientIp = request.headers.get("cf-connecting-ip");

  if (clientIp !== null) {
    headers.set("x-forwarded-for", clientIp);
  }

  try {
    let body: ArrayBuffer | null = null;

    if (request.method === "POST" && request.body !== null) {
      body = await readCappedBody(request.body);

      if (body === null) {
        return emptyResponse(httpStatus.CONTENT_TOO_LARGE);
      }
    }

    const upstream = await fetch(posthogUpstreamUrl(path, url.search), {
      body,
      headers,
      method: request.method,
    });
    const responseHeaders = copyHeaders(upstream.headers, RETURNED_RESPONSE_HEADERS);

    responseHeaders.set("x-content-type-options", "nosniff");

    return new Response(upstream.body, {
      headers: responseHeaders,
      status: upstream.status,
      statusText: upstream.statusText,
    });
  } catch {
    return emptyResponse(httpStatus.BAD_GATEWAY);
  }
}
