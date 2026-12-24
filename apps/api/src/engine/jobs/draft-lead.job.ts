import { time } from "@huglead/shared/constants";
import { claimOnce, releaseClaim } from "../../lib/claims.js";
import { reportMessage } from "../../lib/error-reporting.js";
import { draftingConstants } from "../drafting/constants.js";
import { hasNewerTemplate, prepareDraft, saveDraft } from "../drafting/draft.js";
import { writeMessages } from "../drafting/write-messages.js";
import { type DraftIds, reportWriterFailure } from "../drafting/writer-failure.js";
import { enqueue } from "../enqueue.js";
import type { EngineMessageOf } from "../messages.js";
import { usageRecorder } from "../usage.js";
import type { VendorError } from "../vendor-error.js";

function retryClaimOf({ leadId }: DraftIds): string {
  return `engine:draft-retry:${leadId}`;
}

async function settleFailure(
  failure: VendorError,
  ids: DraftIds,
  nothingWritten: boolean,
): Promise<void> {
  if (failure.retryable && nothingWritten && (await claimOnce(retryClaimOf(ids), time.ONE_DAY))) {
    throw failure;
  }

  await reportWriterFailure(failure, ids);
}

export async function draftLeadJob(message: EngineMessageOf<"lead.draft">): Promise<void> {
  const draft = await prepareDraft(message.leadId);

  if (draft === null) {
    return;
  }

  const ids: DraftIds = { leadId: draft.lead.id, productId: draft.product.id };

  if (draft.tasks.length === 0) {
    reportMessage("Lead left without a message: its product has no template", "warning", {
      extra: { ...ids },
    });
  }

  const written = await writeMessages(draft, {
    recordUsage: usageRecorder({ productId: ids.productId }),
    timeoutMs: draftingConstants.writerTimeoutMs,
    tries: draftingConstants.writerTries,
  });

  if (written.failure !== null) {
    await settleFailure(written.failure, ids, written.best === null);
  } else if (Object.keys(written.refused).length > 0) {
    reportMessage("Lead messages were refused twice", "warning", {
      extra: { ...ids, refused: written.refused },
    });
  }

  await saveDraft(draft, written);
  await releaseClaim(retryClaimOf(ids));

  if (await hasNewerTemplate(draft)) {
    await enqueue(message);
  }
}
