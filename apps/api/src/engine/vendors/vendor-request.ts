import { timeoutSignal } from "@huglead/async-utils";
import type { UsageProvider } from "@huglead/db";
import { httpStatus, time } from "@huglead/shared/constants";
import * as z from "zod";
import { JsonTextSchema } from "../../lib/json-text.js";
import { reserveCost } from "../preview/unpaid-run.js";
import { VendorError } from "../vendor-error.js";

const MAX_NAMED_ISSUES = 3;
const RETRY_AFTER_HEADER = "Retry-After";

const NumericHeaderSchema = z.string().min(1).pipe(z.coerce.number<string>().int().nonnegative());

export interface VendorCall {
  provider: UsageProvider;
  operation: string;
}

export interface VendorRequest extends VendorCall {
  apiKey: string | undefined;
  keyHeader?: string;
  headers?: Readonly<Record<string, string>>;
  method: string;
  url: string;
  body?: unknown;
  maxCostMicros?: number;
  onBrokenBody?: (answer: Pick<VendorAnswer, "headers" | "reservation">) => Promise<void>;
  timeoutMs: number;
}

export interface VendorAnswer {
  body: unknown;
  headers: Headers;
  ok: boolean;
  reservation?: string;
  status: number;
}

export interface VendorStatusDetails {
  code?: string;
  requestId?: string;
  retryable?: boolean;
}

function keyError({ provider, operation }: VendorCall, problem: string): VendorError {
  return new VendorError(`${provider} ${operation} needs an API key, and ${problem}`, {
    provider,
    retryable: false,
    code: "missing_key",
  });
}

export function fitsInHeader(apiKey: string): boolean {
  try {
    new Headers().set("Authorization", `Bearer ${apiKey}`);
    return true;
  } catch {
    return false;
  }
}

function authorizedHeaders(request: VendorRequest): Headers {
  const { apiKey, keyHeader } = request;

  if (apiKey === undefined) {
    throw keyError(request, "none is set");
  }

  if (!fitsInHeader(apiKey)) {
    throw keyError(request, "the one set does not fit in a header");
  }

  const headers = new Headers(request.headers);

  if (keyHeader === undefined) {
    headers.set("Authorization", `Bearer ${apiKey}`);
  } else {
    headers.set(keyHeader, apiKey);
  }

  return headers;
}

function requestInit(request: VendorRequest): RequestInit {
  const { body, method, timeoutMs } = request;
  const headers = authorizedHeaders(request);
  const signal = timeoutSignal(timeoutMs);

  if (body === undefined) {
    return { method, headers, signal };
  }

  headers.set("Content-Type", "application/json");
  return { method, headers, body: JSON.stringify(body), signal };
}

function parseBody(text: string): unknown {
  if (text === "") {
    return undefined;
  }

  const parsed = JsonTextSchema.safeParse(text);
  return parsed.success ? parsed.data : text;
}

function unreachableError({ provider, operation, timeoutMs }: VendorRequest, err: unknown) {
  const timedOut = err instanceof Error && err.name === "TimeoutError";
  const reason = timedOut
    ? `did not answer within ${String(timeoutMs / time.ONE_SECOND)} seconds`
    : "could not be reached";

  return new VendorError(`${provider} ${operation} ${reason}`, {
    provider,
    retryable: true,
    code: "unreachable",
    cause: err,
  });
}

async function readText(
  { onBrokenBody }: VendorRequest,
  response: Response,
  reservation: string | undefined,
): Promise<string> {
  try {
    return await response.text();
  } catch (err) {
    await onBrokenBody?.({ headers: response.headers, reservation });
    throw err;
  }
}

export async function sendVendorRequest(request: VendorRequest): Promise<VendorAnswer> {
  const init = requestInit(request);
  const reservation = await reserveCost(request);

  try {
    const response = await fetch(request.url, init);

    return {
      body: parseBody(await readText(request, response, reservation)),
      headers: response.headers,
      ok: response.ok,
      reservation,
      status: response.status,
    };
  } catch (err) {
    throw unreachableError(request, err);
  }
}

export function isRejected(status: number): boolean {
  return (
    status >= httpStatus.BAD_REQUEST &&
    status < httpStatus.INTERNAL_SERVER_ERROR &&
    status !== httpStatus.REQUEST_TIMEOUT
  );
}

export function numericHeader(headers: Headers, name: string): number | null {
  const parsed = NumericHeaderSchema.safeParse(headers.get(name));
  return parsed.success ? parsed.data : null;
}

export function statusError(
  { provider, operation }: VendorCall,
  { headers, status }: VendorAnswer,
  { code, requestId, retryable = false }: VendorStatusDetails,
): VendorError {
  const labels = [
    `HTTP ${String(status)}`,
    code && `code ${code}`,
    requestId && `request ${requestId}`,
  ];

  return new VendorError(`${provider} ${operation} failed: ${labels.filter(Boolean).join(", ")}`, {
    provider,
    retryable:
      retryable ||
      status === httpStatus.REQUEST_TIMEOUT ||
      status === httpStatus.TOO_MANY_REQUESTS ||
      status >= httpStatus.INTERNAL_SERVER_ERROR ||
      headers.has(RETRY_AFTER_HEADER),
    code,
    status,
    retryAfterSeconds: numericHeader(headers, RETRY_AFTER_HEADER),
  });
}

export function invalidResponseError(
  { provider, operation }: VendorCall,
  { status }: VendorAnswer,
  { issues }: z.ZodError,
  retryable: boolean,
): VendorError {
  const places = issues
    .slice(0, MAX_NAMED_ISSUES)
    .map(({ path }) => ["answer", ...path].map(String).join("."));

  return new VendorError(`${provider} ${operation} sent an unusable ${places.join(", ")}`, {
    provider,
    retryable,
    code: "invalid_response",
    status,
  });
}
