import { time } from "@huglead/shared/constants";
import { claimOnce, releaseClaim } from "../../lib/claims.js";
import { reportError, reportMessage } from "../../lib/error-reporting.js";
import { draftingConstants } from "../drafting/constants.js";
import { hasNewerTemplate, prepareDraft, saveDraft } from "../drafting/draft.js";
import { writeMessages } from "../drafting/write-messages.js";
import { enqueue } from "../enqueue.js";
import type { EngineMessageOf } from "../messages.js";
import { isMissingKey, reportMissingKey } from "../missing-key.js";
import type { VendorError } from "../vendor-error.js";

interface DraftIds {
  leadId: string;
  productId: string;
}

async function settleFailure(
  failure: VendorError,
  ids: DraftIds,
  nothingWritten: boolean,
): Promise<void> {
  if (isMissingKey(failure)) {
    await reportMissingKey("OPENROUTER_API_KEY");
    return;
  }

  const retryClaim = `engine:draft-retry:${ids.leadId}`;
  const canRetry = failure.retryable && nothingWritten;

  if (canRetry && (await claimOnce(retryClaim, time.ONE_DAY))) {
    throw failure;
  }

  reportError(failure, { extra: { ...ids } });

  if (canRetry) {
    await releaseClaim(retryClaim);
  }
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

  if (await hasNewerTemplate(draft)) {
    await enqueue(message);
  }
}
