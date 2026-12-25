import { httpStatus, time } from "@huglead/shared/constants";
import * as z from "zod";
import { env } from "../../env.js";
import { JsonTextSchema } from "../../lib/json-text.js";
import { engineConstants } from "../constants.js";
import { previewConstants } from "../preview/constants.js";
import { currentUnpaidRun } from "../preview/unpaid-run.js";
import { profileConstants } from "../profile/constants.js";
import type { RecordUsage } from "../usage.js";
import {
  invalidResponseError,
  sendVendorRequest,
  statusError,
  type VendorAnswer,
} from "./vendor-request.js";

interface TokenPrice {
  completion: number;
  prompt: number;
}

const COMPLETIONS_URL = "https://openrouter.ai/api/v1/chat/completions";
const COST_MICROS_PER_CREDIT = 1_000_000;
const DEFAULT_TIMEOUT_MS = time.ONE_MINUTE;
const PROMPT_OVERHEAD_TOKENS = 1000;
const MAX_MICROS_PER_TOKEN: Readonly<Record<string, TokenPrice | undefined>> = {
  [engineConstants.graderModel]: { prompt: 0.3, completion: 1.2 },
  [profileConstants.model]: { prompt: 3, completion: 15 },
};
const UNFINISHED_REASONS: ReadonlySet<string | null | undefined> = new Set(["error", "length"]);

const UsageBodySchema = z.object({
  usage: z.object({
    cost: z.number().nonnegative().nullable().catch(null),
    total_tokens: z.int().nonnegative().catch(0),
  }),
});

const ErrorBodySchema = z
  .object({
    error: z
      .object({
        code: z.union([z.number(), z.string()]).transform(String),
        metadata: z
          .object({ reason: z.string().regex(/^\w{1,60}$/) })
          .nullish()
          .catch(null),
      })
      .transform(({ code, metadata }) => [code, metadata?.reason].filter(Boolean).join(" "))
      .optional(),
  })
  .catch({});

export type ReasoningEffort = "none" | "low" | "high";

export interface StructuredCompletionRequest<T> {
  operation: string;
  model: string;
  name: string;
  schema: z.ZodType<T>;
  messages: ReadonlyArray<{ role: "system" | "user"; content: string }>;
  maxTokens: number;
  reasoningEffort?: ReasoningEffort;
  temperature?: number;
  sendsMaxPrice?: boolean;
  timeoutMs?: number;
}

function completionSchema<T>(schema: z.ZodType<T>) {
  const choice = z.object({
    error: z.null().optional(),
    finish_reason: z
      .string()
      .nullish()
      .refine((reason) => !UNFINISHED_REASONS.has(reason)),
    message: z.object({ content: JsonTextSchema.pipe(schema) }),
  });

  return z.object({ error: z.null().optional(), choices: z.tuple([choice], z.unknown()) });
}

function highestCostMicros(body: object, maxTokens: number, price: TokenPrice): number {
  const promptBytes = new TextEncoder().encode(JSON.stringify(body)).length;
  return (promptBytes + PROMPT_OVERHEAD_TOKENS) * price.prompt + maxTokens * price.completion;
}

function isRejected({ status }: VendorAnswer): boolean {
  return (
    status >= httpStatus.BAD_REQUEST &&
    status < httpStatus.INTERNAL_SERVER_ERROR &&
    status !== httpStatus.REQUEST_TIMEOUT
  );
}

export async function completeStructured<T>(
  request: StructuredCompletionRequest<T>,
  recordUsage: RecordUsage,
): Promise<T> {
  const { messages, model, name, operation, schema, temperature } = request;
  const call = { provider: "openrouter", operation } as const;
  const isUnpaid = currentUnpaidRun() !== undefined;
  const maxPrice =
    isUnpaid || request.sendsMaxPrice === true ? MAX_MICROS_PER_TOKEN[model] : undefined;
  const { maxTokens, reasoningEffort } =
    isUnpaid && model === profileConstants.model ? previewConstants.profileRequest : request;
  const body = {
    model,
    messages,
    max_tokens: maxTokens,
    reasoning: reasoningEffort === undefined ? undefined : { effort: reasoningEffort },
    temperature,
    response_format: {
      type: "json_schema",
      json_schema: { name, strict: true, schema: z.toJSONSchema(schema) },
    },
    provider: { require_parameters: true, max_price: maxPrice },
  };
  const answer = await sendVendorRequest({
    ...call,
    apiKey: env.OPENROUTER_API_KEY,
    method: "POST",
    url: COMPLETIONS_URL,
    body,
    maxCostMicros:
      maxPrice === undefined ? undefined : highestCostMicros(body, maxTokens, maxPrice),
    timeoutMs: request.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  });
  const billed = UsageBodySchema.safeParse(answer.body);

  if (billed.success) {
    const { cost, total_tokens: units } = billed.data.usage;
    const { reservation } = answer;

    if (cost !== null || reservation === undefined) {
      const costMicros = Math.round((cost ?? 0) * COST_MICROS_PER_CREDIT);
      await recordUsage({ ...call, units, costMicros, reservation });
    }
  } else if (answer.reservation !== undefined && isRejected(answer)) {
    await recordUsage({ ...call, units: 0, costMicros: 0, reservation: answer.reservation });
  }

  if (!answer.ok) {
    throw statusError(call, answer, { code: ErrorBodySchema.parse(answer.body).error });
  }

  const completion = completionSchema(schema).safeParse(answer.body);

  if (!completion.success) {
    throw invalidResponseError(call, answer, completion.error, true);
  }

  return completion.data.choices[0].message.content;
}
