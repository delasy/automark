import type { SignalQuery } from "@huglead/db";
import { httpStatus, time } from "@huglead/shared/constants";
import * as z from "zod";
import { env } from "../../env.js";
import type { RecordUsage } from "../usage.js";
import { VendorError } from "../vendor-error.js";
import { reportedStatus } from "./vendor-answer.js";
import {
  invalidResponseError,
  numericHeader,
  sendVendorRequest,
  statusError,
  type VendorAnswer,
  type VendorCall,
} from "./vendor-request.js";

export const COST_MICROS_PER_USD = 1_000_000;
const BASE_URL = "https://treg.to/call";
const TIMEOUT_MS = time.ONE_MINUTE;
const RETRYABLE_STATUSES: ReadonlySet<number> = new Set([
  httpStatus.CONFLICT,
  httpStatus.FAILED_DEPENDENCY,
]);

const ErrorBodySchema = z.object({ detail: z.object({ error: z.string() }) });

export interface TregRequest<T> {
  endpoint: string;
  method: "GET" | "POST";
  params: Readonly<Record<string, boolean | number | string | readonly string[]>>;
  maxCostUsd: number;
  item: number | string;
  route?: "flash";
  schema: z.ZodType<T>;
  timeoutMs?: number;
}

export interface TregCaller {
  request<T>(request: TregRequest<T>): Promise<T | null>;
}

export interface TregClient extends TregCaller {
  isReplay: () => boolean;
}

function callTarget({ endpoint, method, params }: TregRequest<unknown>) {
  const url = `${BASE_URL}/${endpoint}`;

  if (method === "POST") {
    return { method, url, body: params };
  }

  const search = new URLSearchParams(
    Object.entries(params).map(([name, value]) => [name, String(value)]),
  );

  return { method, url: `${url}?${search.toString()}` };
}

function isEmpty(answer: VendorAnswer): boolean {
  return (
    answer.headers.get("X-Treg-Result-State") === "empty" ||
    reportedStatus(answer) === httpStatus.NOT_FOUND
  );
}

function failedStatus(answer: VendorAnswer): number | null {
  const reported = reportedStatus(answer);

  if (reported !== null || !answer.ok) {
    return reported ?? answer.status;
  }

  return answer.headers.has("X-Treg-Upstream-Failed") ? httpStatus.FAILED_DEPENDENCY : null;
}

function errorCode({ body, headers }: VendorAnswer): string | undefined {
  const isTregError = headers.get("X-Treg-Error") === "1";
  return isTregError ? ErrorBodySchema.safeParse(body).data?.detail.error : undefined;
}

function callError(call: VendorCall, answer: VendorAnswer, isFree: boolean): VendorError {
  const { message, retryable, ...details } = statusError(call, answer, { code: errorCode(answer) });

  return new VendorError(message, {
    ...details,
    retryable: isFree && (retryable || RETRYABLE_STATUSES.has(answer.status)),
  });
}

export function tregClient(
  { id, nextRunAt }: Pick<SignalQuery, "id" | "nextRunAt">,
  recordUsage: RecordUsage,
): TregClient {
  let replayed = false;

  return {
    isReplay: () => replayed,
    request: async (request) => {
      const { endpoint, item, maxCostUsd, route, schema, timeoutMs = TIMEOUT_MS } = request;
      const call = { provider: "treg", operation: endpoint } as const;
      const maxCostMicros = Math.round(maxCostUsd * COST_MICROS_PER_USD);
      const answer = await sendVendorRequest({
        ...call,
        ...callTarget(request),
        apiKey: env.TREG_TOKEN,
        keyHeader: "X-Treg-Token",
        headers: {
          "Cache-Control": "no-cache",
          "Idempotency-Key": `${id}:${String(nextRunAt.getTime())}:${endpoint}:${String(item)}`,
          "X-Treg-Route-Max-Cost": String(maxCostUsd),
          ...(route !== undefined && { "X-Treg-Route": route }),
        },
        maxCostMicros,
        timeoutMs,
      });
      const { reservation } = answer;
      replayed = answer.headers.get("X-Treg-Idempotent-Replay") === "true";
      const reportedMicros = numericHeader(answer.headers, "X-Treg-Cost-Micro");
      const costMicros = reportedMicros ?? (answer.ok ? maxCostMicros : 0);

      await recordUsage({
        ...call,
        units: 1,
        costMicros: reservation === undefined ? costMicros : (reportedMicros ?? maxCostMicros),
        reservation,
      });

      if (isEmpty(answer)) {
        return null;
      }

      const paidBefore = numericHeader(answer.headers, "X-Treg-Original-Cost-Micro") ?? 0;
      const isFree = costMicros === 0 && paidBefore === 0;
      const status = failedStatus(answer);

      if (status !== null) {
        throw callError(call, { ...answer, status }, isFree);
      }

      const parsed = schema.safeParse(answer.body);

      if (!parsed.success) {
        throw invalidResponseError(call, answer, parsed.error, isFree);
      }

      return parsed.data;
    },
  };
}
