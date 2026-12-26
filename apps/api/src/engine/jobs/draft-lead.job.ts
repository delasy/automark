import { reportMessage } from "../../lib/error-reporting.js";
import { draftingConstants } from "../drafting/constants.js";
import { hasNewerTemplate, markReady, prepareDraft, saveDraft } from "../drafting/draft.js";
import { usesOwnTemplate } from "../drafting/own-template.js";
import { writeInTurn } from "../drafting/write-in-turn.js";
import type { WrittenMessages } from "../drafting/write-messages.js";
import { rememberWriterBalance } from "../drafting/writer-balance.js";
import { type DraftIds, reportWriterFailure } from "../drafting/writer-failure.js";
import { enqueue } from "../enqueue.js";
import type { UnfinishedJob } from "../handlers.js";
import type { EngineMessageOf } from "../messages.js";
import { isMissingKey } from "../missing-key.js";
import { reportFailure } from "../report-failure.js";
import { usageRecorder } from "../usage.js";

type DraftMessage = EngineMessageOf<"lead.draft">;

const { longestPlaceWaitSeconds, maxPlaceWaits, placeWaitSeconds, writerTimeoutMs, writerTries } =
  draftingConstants;

async function waitForPlace(message: DraftMessage): Promise<void> {
  const waits = (message.waits ?? 0) + 1;

  if (waits <= maxPlaceWaits) {
    const longest = Math.min(placeWaitSeconds * (waits + 1), longestPlaceWaitSeconds);
    const delaySeconds = Math.ceil(longest * (0.5 + Math.random() / 2));
    await enqueue({ ...message, waits }, { delaySeconds });
  }
}

async function reportProblems({ failure, messages, refused }: WrittenMessages, ids: DraftIds) {
  if (failure === null) {
    if (Object.keys(refused).length > 0) {
      reportMessage("Lead messages were refused twice", "warning", { extra: { ...ids, refused } });
    }

    return;
  }

  if (Object.keys(messages).length === 0 && !isMissingKey(failure)) {
    throw failure;
  }

  await reportWriterFailure(failure, ids);
}

export async function draftLeadJob(message: DraftMessage): Promise<UnfinishedJob | undefined> {
  const draft = await prepareDraft(message.leadId);

  if (draft === null) {
    return undefined;
  }

  if (usesOwnTemplate(draft.product, draft.templates)) {
    await markReady(draft.lead);
    return undefined;
  }

  const ids: DraftIds = { leadId: draft.lead.id, productId: draft.product.id };
  const askedAt = new Date();
  const written = await writeInTurn(draft, {
    recordUsage: usageRecorder({ productId: ids.productId }),
    timeoutMs: writerTimeoutMs,
    tries: writerTries,
  });

  if (written === null) {
    await waitForPlace(message);
    return "waiting";
  }

  if (draft.tasks.length > 0) {
    await reportFailure("writer_balance", async () => rememberWriterBalance(written, askedAt), {
      ...ids,
    });
  }

  await reportProblems(written, ids);
  await saveDraft(draft, written);

  if (await hasNewerTemplate(draft)) {
    await enqueue({ type: message.type, leadId: message.leadId });
  }

  return Object.keys({ ...draft.lead.messages, ...written.messages }).length > 0
    ? undefined
    : "no_message";
}
