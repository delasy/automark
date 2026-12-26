import { repositories } from "@huglead/db";
import { reportMessage } from "../lib/error-reporting.js";
import { BALANCE_RETRY_MS } from "./balance-refusal.js";
import { engineConstants } from "./constants.js";
import { writerBalance } from "./drafting/writer-balance.js";
import { enqueue, enqueueAll } from "./enqueue.js";

const { leadsPerTick, minWaitMs } = engineConstants.withoutMessage;

async function tryOneDraft(now: Date, untouchedSince: Date): Promise<void> {
  const lead = await repositories.lead.takeLongestWithoutTry({ now, untouchedSince });

  if (lead !== null) {
    await enqueue({ type: "lead.draft", leadId: lead.id });
  }
}

export async function sendLeadsWithoutMessage(now: Date = new Date()): Promise<void> {
  const balance = await writerBalance(now);
  const settledSince = new Date(now.getTime() - BALANCE_RETRY_MS);

  if (balance.state === "refuses") {
    return;
  }

  if (balance.state === "try_one") {
    await tryOneDraft(now, settledSince);
    return;
  }

  const { answeredSince } = balance;
  const leads = await repositories.lead.takeWithoutMessage({
    limit: leadsPerTick,
    now,
    refusedBefore: answeredSince < settledSince ? answeredSince : settledSince,
    untouchedSince: new Date(now.getTime() - minWaitMs),
  });

  if (leads.length === 0) {
    return;
  }

  reportMessage("Leads still have no message", "warning", {
    extra: {
      leadIds: leads.map(({ id }) => id),
      oldest: new Date(Math.min(...leads.map(({ createdAt }) => createdAt.getTime()))),
    },
  });
  await enqueueAll(
    leads.map(({ id: leadId }) => ({ type: "lead.enrich", leadId, isRepeat: true })),
  );
}
