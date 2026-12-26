import { httpStatus, time } from "@huglead/shared/constants";
import { claimOnce } from "../lib/claims.js";
import { reportMessage } from "../lib/error-reporting.js";
import { enqueue } from "./enqueue.js";
import type { EngineMessage } from "./messages.js";
import { VendorError } from "./vendor-error.js";

export const BALANCE_RETRY_MS = time.FIFTEEN_MINUTES;

const REPORT_EVERY_MS = 6 * time.ONE_HOUR;

const SENT_AGAIN: ReadonlySet<EngineMessage["type"]> = new Set([
  "events.plan",
  "searches.extend",
  "searches.replan",
]);

const EMPTY_BALANCE_CODES: ReadonlySet<string | null> = new Set([
  "insufficient_balance",
  "funds_required",
  "member_spend_cap_reached",
  "platform_daily_cap_reached",
]);

export function isBalanceRefusal(error: unknown): error is VendorError {
  return (
    error instanceof VendorError &&
    (EMPTY_BALANCE_CODES.has(error.code) ||
      (error.status === httpStatus.PAYMENT_REQUIRED && error.provider !== "treg"))
  );
}

export async function reportEmptyBalance({ code, provider, status }: VendorError): Promise<void> {
  if (await claimOnce(`engine:empty-balance:${provider}`, REPORT_EVERY_MS)) {
    reportMessage(`Add money to the ${provider} account: it refuses paid requests`, "error", {
      extra: { code, provider, status },
    });
  }
}

export async function sendAgainLater(job: EngineMessage): Promise<void> {
  if (!SENT_AGAIN.has(job.type) || !("productId" in job)) {
    return;
  }

  const claimKey = `engine:sent-again:${job.type}:${job.productId}`;

  if (await claimOnce(claimKey, BALANCE_RETRY_MS - time.ONE_MINUTE)) {
    await enqueue(job, { delaySeconds: BALANCE_RETRY_MS / time.ONE_SECOND });
  }
}
