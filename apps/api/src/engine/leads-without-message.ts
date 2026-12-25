import { repositories } from "@huglead/db";
import { reportMessage } from "../lib/error-reporting.js";
import { engineConstants } from "./constants.js";
import { enqueueAll } from "./enqueue.js";
import { isCompanyKey } from "./person.js";

const { leadsPerTick, minWaitMs } = engineConstants.withoutMessage;

export async function sendLeadsWithoutMessage(now: Date = new Date()): Promise<void> {
  const leads = await repositories.lead.takeWithoutMessage({
    limit: leadsPerTick,
    now,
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
    leads.map(({ id: leadId, personKey }) => ({
      type: isCompanyKey(personKey) ? "lead.draft" : "lead.enrich",
      leadId,
    })),
  );
}
