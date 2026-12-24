import { time } from "@huglead/shared/constants";
import * as z from "zod";
import { env } from "../../env.js";
import type { RecordUsage } from "../usage.js";
import {
  invalidResponseError,
  JsonTextSchema,
  sendVendorRequest,
  statusError,
} from "./vendor-request.js";

const COMPLETIONS_URL = "https://openrouter.ai/api/v1/chat/completions";
const COST_MICROS_PER_CREDIT = 1_000_000;
const DEFAULT_TIMEOUT_MS = time.ONE_MINUTE;
const UNFINISHED_REASONS: ReadonlySet<string | null | undefined> = new Set(["error", "length"]);

const UsageBodySchema = z.object({
  usage: z.object({
    cost: z.number().nonnegative().catch(0),
    total_tokens: z.int().nonnegative().catch(0),
  }),
});

const ErrorBodySchema = z
  .object({
    error: z.object({ code: z.union([z.number(), z.string()]).transform(String) }).optional(),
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

export async function completeStructured<T>(
  request: StructuredCompletionRequest<T>,
  recordUsage: RecordUsage,
): Promise<T> {
  const { maxTokens, messages, model, name, operation, reasoningEffort, schema, temperature } =
    request;
  const call = { provider: "openrouter", operation } as const;
  const answer = await sendVendorRequest({
    ...call,
    apiKey: env.OPENROUTER_API_KEY,
    method: "POST",
    url: COMPLETIONS_URL,
    body: {
      model,
      messages,
      max_tokens: maxTokens,
      reasoning: reasoningEffort === undefined ? undefined : { effort: reasoningEffort },
      temperature,
      response_format: {
        type: "json_schema",
        json_schema: { name, strict: true, schema: z.toJSONSchema(schema) },
      },
      provider: { require_parameters: true },
    },
    timeoutMs: request.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  });
  const billed = UsageBodySchema.safeParse(answer.body);

  if (billed.success) {
    const { cost, total_tokens: units } = billed.data.usage;
    await recordUsage({ ...call, units, costMicros: Math.round(cost * COST_MICROS_PER_CREDIT) });
  }

  if (!answer.ok) {
    throw statusError(call, answer, { code: ErrorBodySchema.parse(answer.body).error?.code });
  }

  const completion = completionSchema(schema).safeParse(answer.body);

  if (!completion.success) {
    throw invalidResponseError(call, answer, completion.error, true);
  }

  return completion.data.choices[0].message.content;
}
