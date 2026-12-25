import { time } from "@huglead/shared/constants";
import * as z from "zod";
import { env } from "../../env.js";
import type { RecordUsage } from "../usage.js";
import {
  invalidResponseError,
  numericHeader,
  sendVendorRequest,
  statusError,
  type VendorAnswer,
} from "./vendor-request.js";

const BASE_URL = "https://api.context.dev/v1";
export const COST_MICROS_PER_CREDIT = 2000;
export const maxCredits = { brand: 20, peopleEnrich: 40, peopleSearch: 20, scrape: 4 } as const;
const DEFAULT_TIMEOUT_MS = time.TWO_MINUTES + time.TEN_SECONDS;

const CreditsBodySchema = z.object({
  key_metadata: z.object({ credits_consumed: z.int().nonnegative() }),
});

const ErrorBodySchema = z
  .object({
    error_code: z.string().optional().catch(undefined),
    request_id: z.string().optional().catch(undefined),
  })
  .catch({});

export interface ContextDevRequest<T> {
  operation: string;
  method: "DELETE" | "GET" | "PATCH" | "POST";
  highestCredits?: number;
  path: `/${string}`;
  body?: unknown;
  schema: z.ZodType<T>;
  timeoutMs?: number;
}

export interface ContextDevClient {
  request<T>(request: ContextDevRequest<T>): Promise<T>;
}

function creditsUsed({ body, headers }: Pick<VendorAnswer, "body" | "headers">): number | null {
  const fromHeader = numericHeader(headers, "X-Credits-Used");

  if (fromHeader !== null) {
    return fromHeader;
  }

  const parsed = CreditsBodySchema.safeParse(body);
  return parsed.success ? parsed.data.key_metadata.credits_consumed : null;
}

export function contextDevClient(recordUsage: RecordUsage): ContextDevClient {
  return {
    request: async ({
      operation,
      method,
      path,
      body,
      highestCredits,
      schema,
      timeoutMs = DEFAULT_TIMEOUT_MS,
    }) => {
      const call = { provider: "context_dev", operation } as const;
      const recordCredits = async (
        answer: Pick<VendorAnswer, "body" | "headers" | "reservation">,
      ): Promise<void> => {
        const { reservation } = answer;
        const credits = creditsUsed(answer);

        if (credits !== null || reservation === undefined) {
          const units = credits ?? 0;
          const costMicros = units * COST_MICROS_PER_CREDIT;
          await recordUsage({ ...call, units, costMicros, reservation });
        }
      };
      const answer = await sendVendorRequest({
        ...call,
        apiKey: env.CONTEXT_DEV_API_KEY,
        method,
        url: `${BASE_URL}${path}`,
        body,
        maxCostMicros:
          highestCredits === undefined ? undefined : highestCredits * COST_MICROS_PER_CREDIT,
        onBrokenBody: async (broken) => recordCredits({ ...broken, body: undefined }),
        timeoutMs,
      });

      await recordCredits(answer);

      if (!answer.ok) {
        const { error_code: code, request_id: requestId } = ErrorBodySchema.parse(answer.body);
        throw statusError(call, answer, { code, requestId });
      }

      const parsed = schema.safeParse(answer.body);

      if (!parsed.success) {
        throw invalidResponseError(call, answer, parsed.error, false);
      }

      return parsed.data;
    },
  };
}
