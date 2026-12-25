import type { ClientResponse, SuccessStatusCode } from "@huglead/rpc";
import { errors, httpStatus } from "@huglead/shared/constants";
import type { ErrorResponse } from "@huglead/shared/dtos";
import { ErrorResponseSchema } from "@huglead/shared/dtos";
import { isBrowserFetchFailure, readJsonBodyOrNull, type JsonBody } from "@huglead/shared/utils";

export const REQUEST_ID_HEADER = "X-Request-Id";

type AnyClientResponse = ClientResponse<unknown, number, "json">;

type UnwrapCall = () => Promise<AnyClientResponse>;

type SuccessJsonData<F extends UnwrapCall> = F extends () => Promise<infer R>
  ? R extends ClientResponse<infer T, infer S, "json">
    ? S extends SuccessStatusCode
      ? T
      : never
    : never
  : never;

export class ApiError extends Error {
  public readonly body: unknown;
  public readonly details: ErrorResponse["details"];
  public readonly requestId: string | null;
  public readonly status: number;

  public constructor(
    message: string,
    status: number,
    details?: ErrorResponse["details"],
    body?: unknown,
    requestId: string | null = null,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
    this.body = body;
    this.requestId = requestId;
  }
}

const MISSING_STATUSES: ReadonlySet<number> = new Set([
  httpStatus.BAD_REQUEST,
  httpStatus.NOT_FOUND,
]);

export function isMissing(error: unknown): boolean {
  return error instanceof ApiError && MISSING_STATUSES.has(error.status);
}

interface CheckedResponse extends JsonBody {
  headers: Pick<Headers, "get">;
  ok: boolean;
  status: number;
}

async function throwIfNotOk(response: CheckedResponse, fallbackMessage: string): Promise<void> {
  if (response.ok) {
    return;
  }

  const requestId = response.headers.get(REQUEST_ID_HEADER);
  const body = await readJsonBodyOrNull(response);
  const parsed = ErrorResponseSchema.safeParse(body);

  if (parsed.success) {
    throw new ApiError(parsed.data.message, response.status, parsed.data.details, body, requestId);
  }

  throw new ApiError(fallbackMessage, response.status, undefined, body, requestId);
}

export async function unwrapJson<F extends UnwrapCall>(
  call: F,
  fallbackMessage: string,
): Promise<SuccessJsonData<F>> {
  const response = await call();
  await throwIfNotOk(response, fallbackMessage);

  return (await response.json()) as SuccessJsonData<F>;
}

const errorCodes: ReadonlySet<string> = new Set(Object.values(errors));

export function getReadableMessage(message: string | undefined, fallback: string): string {
  return message === undefined || errorCodes.has(message) ? fallback : message;
}

export type StatusMessages = Readonly<Record<number, string>>;

export function getErrorMessage(
  err: unknown,
  fallback: string,
  statusMessages?: StatusMessages,
): string {
  if (err instanceof ApiError) {
    const override = statusMessages?.[err.status];

    if (override) {
      return override;
    }
  }

  if (isBrowserFetchFailure(err)) {
    return fallback;
  }

  return err instanceof Error ? getReadableMessage(err.message, fallback) : fallback;
}
