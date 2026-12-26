import type { Message, MessageBatch } from "@cloudflare/workers-types";
import { time } from "@huglead/shared/constants";
import {
  type ErrorScope,
  reportError,
  reportMessage,
  withErrorScope,
} from "../lib/error-reporting.js";
import { isBalanceRefusal, reportEmptyBalance, sendAgainLater } from "./balance-refusal.js";
import { jobHandlers, type JobHandlers } from "./handlers.js";
import { dropJob, runWithAccess } from "./job-access.js";
import { jobIds, type JobOutcome, logJob } from "./job-log.js";
import {
  type EngineMessage,
  type EngineMessageOf,
  EngineMessageSchema,
  type EngineMessageType,
} from "./messages.js";
import { previewConstants } from "./preview/constants.js";
import { enqueuePreviewLeads } from "./preview/resume-paid-work.js";
import { BudgetRefusedError, reportBudgetRefusal } from "./preview/unpaid-run.js";
import { reportFailure } from "./report-failure.js";
import { hideMismatch } from "./targeting/hidden-leads.js";
import { VendorError } from "./vendor-error.js";

const FIRST_RETRY_SECONDS = time.THIRTY_SECONDS / time.ONE_SECOND;
const MAX_RETRY_SECONDS = time.ONE_HOUR / time.ONE_SECOND;

function retryDelaySeconds(error: unknown, attempts: number): number {
  const backoff = FIRST_RETRY_SECONDS * 2 ** (attempts - 1);
  const requested = error instanceof VendorError ? (error.retryAfterSeconds ?? 0) : 0;

  return Math.min(Math.max(backoff, requested), MAX_RETRY_SECONDS);
}

async function runJob<T extends EngineMessageType>(
  type: T,
  message: EngineMessageOf<T>,
  handlers: JobHandlers,
): Promise<JobOutcome> {
  const loadHandler = handlers[type];

  if (loadHandler === undefined) {
    reportMessage("Engine job dropped: no handler for its type", "warning", { extra: { type } });
    return "dropped";
  }

  let outcome: JobOutcome = "dropped";

  await runWithAccess(message, async () => {
    const handler = await loadHandler();
    outcome = (await handler(message)) ?? "done";
  });

  return outcome;
}

function canRunAgain({ type }: EngineMessage, { reason }: BudgetRefusedError): boolean {
  return reason === "busy" && type !== "profile.build";
}

async function giveUp(job: EngineMessage, { run }: BudgetRefusedError): Promise<void> {
  await dropJob(job);

  if (job.type === "lead.enrich" && (await hideMismatch(job.leadId))) {
    await enqueuePreviewLeads(run.productId);
  }
}

async function settleRefusal(
  message: Message,
  job: EngineMessage,
  refusal: BudgetRefusedError,
): Promise<void> {
  if (canRunAgain(job, refusal) && message.attempts < previewConstants.busyTries) {
    message.retry({ delaySeconds: previewConstants.busyRetrySeconds });
    return;
  }

  await reportFailure("engine_unpaid_drop", () => giveUp(job, refusal));
  await reportFailure("engine_unpaid_limit", () => reportBudgetRefusal(refusal));
  message.ack();
}

async function consumeMessage(
  message: Message,
  handlers: JobHandlers,
  scope: ErrorScope,
): Promise<void> {
  scope.setUser(null);

  const parsed = EngineMessageSchema.safeParse(message.body);

  if (!parsed.success) {
    reportMessage("Engine job dropped: invalid body", "warning", {
      extra: { messageId: message.id },
    });
    message.ack();
    return;
  }

  const { data: job } = parsed;
  const { type } = job;
  const run = { attempt: message.attempts, job, startedAt: performance.now() };
  scope.setTag("job", type);

  try {
    logJob(run, await runJob(type, job, handlers));
  } catch (err) {
    if (err instanceof BudgetRefusedError) {
      logJob(run, "refused", err);
      await settleRefusal(message, job, err);
      return;
    }

    logJob(run, "failed", err);
    const isForBalance = isBalanceRefusal(err);

    if (isForBalance) {
      await reportFailure("engine_empty_balance", async () => reportEmptyBalance(err));
    } else {
      reportError(err, { extra: { type, attempt: message.attempts, ...jobIds(job) } });
    }

    if (!(err instanceof VendorError) || err.retryable) {
      message.retry({ delaySeconds: retryDelaySeconds(err, message.attempts) });
      return;
    }

    if (isForBalance) {
      await reportFailure("engine_send_again", async () => sendAgainLater(job), jobIds(job));
    }
  }

  message.ack();
}

export async function consumeEngineBatch(
  batch: MessageBatch<unknown>,
  handlers: JobHandlers = jobHandlers,
): Promise<void> {
  await Promise.all(
    batch.messages.map((message) =>
      withErrorScope((scope) => consumeMessage(message, handlers, scope)),
    ),
  );
}
