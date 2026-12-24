import { time } from "@huglead/shared/constants";
import * as z from "zod";
import { env } from "../../env.js";
import type { RecordUsage } from "../usage.js";
import { usableItems } from "./vendor-answer.js";
import { invalidResponseError, sendVendorRequest, statusError } from "./vendor-request.js";

const ACTORS_URL = "https://api.apify.com/v2/actors";
const ACTOR_OWNER = "harvestapi";
const COST_MICROS_PER_ITEM = 2000;
const COST_MICROS_PER_EMPTY_RUN = 1000;
const RUN_TIMEOUT_SECONDS = 90;
const RUN_FAILED_CODE = "run-failed";
const TIMEOUT_MS = RUN_TIMEOUT_SECONDS * time.ONE_SECOND + time.TEN_SECONDS;

const ItemCountSchema = z
  .array(z.unknown())
  .transform((items) => items.length)
  .catch(0);

const ErrorBodySchema = z.object({ error: z.object({ type: z.string() }) });

export interface ActorRun<T> {
  actor: string;
  input: Readonly<Record<string, unknown>>;
  maxCostUsd: number;
  itemSchema: z.ZodType<T>;
}

export async function runActor<T>(
  { actor, input, itemSchema, maxCostUsd }: ActorRun<T>,
  recordUsage: RecordUsage,
): Promise<T[]> {
  const call = { provider: "apify", operation: actor } as const;
  const params = new URLSearchParams({
    timeout: String(RUN_TIMEOUT_SECONDS),
    maxTotalChargeUsd: String(maxCostUsd),
  });
  const answer = await sendVendorRequest({
    ...call,
    apiKey: env.APIFY_TOKEN,
    method: "POST",
    url: `${ACTORS_URL}/${ACTOR_OWNER}~${actor}/run-sync-get-dataset-items?${params.toString()}`,
    body: input,
    timeoutMs: TIMEOUT_MS,
  });

  if (!answer.ok) {
    const code = ErrorBodySchema.safeParse(answer.body).data?.error.type;
    throw statusError(call, answer, { code, retryable: code === RUN_FAILED_CODE });
  }

  const count = ItemCountSchema.parse(answer.body);
  const costMicros = count === 0 ? COST_MICROS_PER_EMPTY_RUN : count * COST_MICROS_PER_ITEM;

  await recordUsage({ ...call, units: Math.max(count, 1), costMicros });

  const items = usableItems(itemSchema).safeParse(answer.body);

  if (!items.success) {
    throw invalidResponseError(call, answer, items.error, true);
  }

  return items.data;
}
