import { repositories, type UsageProvider } from "@huglead/db";
import { BALANCE_RETRY_MS, isBalanceRefusal } from "../balance-refusal.js";
import type { WrittenMessages } from "./write-messages.js";

const WRITER_PROVIDER: UsageProvider = "openrouter";

type WriterBalance =
  { answeredSince: Date; state: "answers" } | { state: "refuses" } | { state: "try_one" };

export async function rememberWriterBalance(
  { failure }: Pick<WrittenMessages, "failure">,
  askedAt: Date,
): Promise<void> {
  if (failure === null) {
    await repositories.providerHealth.recordSuccess(WRITER_PROVIDER, askedAt);
  } else if (isBalanceRefusal(failure)) {
    const now = new Date();
    const until = new Date(now.getTime() + BALANCE_RETRY_MS);
    await repositories.providerHealth.suspend({ now, provider: WRITER_PROVIDER, until });
  }
}

export async function writerBalance(now: Date): Promise<WriterBalance> {
  const health = await repositories.providerHealth.find(WRITER_PROVIDER);

  if (health?.suspendedUntil === null) {
    return { answeredSince: health.updatedAt, state: "answers" };
  }

  return { state: health !== null && health.suspendedUntil > now ? "refuses" : "try_one" };
}
