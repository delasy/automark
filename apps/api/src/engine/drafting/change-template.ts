import { type MessageChannel, type MessageTemplate, type Product, repositories } from "@huglead/db";
import { enqueue, enqueueAll } from "../enqueue.js";
import { usageRecorder } from "../usage.js";
import { leadChannels } from "./channels.js";
import { draftingConstants } from "./constants.js";
import { prepareDraft, saveDraft } from "./draft.js";
import { isEditedTemplate } from "./edited-template.js";
import { writeInTurn } from "./write-in-turn.js";
import { reportWriterFailure } from "./writer-failure.js";

export type TemplateChange = Partial<Pick<MessageTemplate, "instructions" | "text">>;

interface QueuedRewrites {
  previewLeadId: string | null;
  rewriting: number;
}

const { previewCandidates, previewJobDelaySeconds, previewTimeoutMs, templateWriteTries } =
  draftingConstants;

export async function changeTemplate(
  productId: string,
  channel: MessageChannel,
  change: TemplateChange,
): Promise<MessageTemplate | null> {
  for (let attempt = 0; attempt < templateWriteTries; attempt += 1) {
    const templates = await repositories.messageTemplate.listByProductId(productId);
    const current = templates.find((template) => template.channel === channel);

    if (current === undefined) {
      return null;
    }

    const { version } = current;
    const isEdited = isEditedTemplate(current);
    const text = change.text ?? (isEdited ? current.text : "");
    const instructions = change.instructions ?? (isEdited ? current.instructions : "");

    if (isEdited && text === current.text && instructions === current.instructions) {
      return current;
    }

    if (
      await repositories.messageTemplate.updateIfVersion({
        channel,
        instructions,
        productId,
        text,
        version,
      })
    ) {
      return { ...current, instructions, text, version: version + 1 };
    }
  }

  throw new Error(`The ${channel} template of product ${productId} kept changing`);
}

export async function queueRewrites(
  { id: productId, organizationId }: Pick<Product, "id" | "organizationId">,
  channel: MessageChannel,
): Promise<QueuedRewrites> {
  const [candidates, readyIds] = await Promise.all([
    repositories.lead.list({
      limit: previewCandidates,
      statuses: ["ready"],
      organizationId,
    }),
    repositories.lead.listIdsByStatus(productId, ["ready"]),
  ]);
  const previewLeadId =
    candidates.find((lead) => leadChannels(lead).some((reachable) => reachable.channel === channel))
      ?.id ?? null;
  const otherIds = readyIds.filter((id) => id !== previewLeadId);

  await enqueueAll(otherIds.map((leadId) => ({ type: "lead.draft", leadId })));

  if (previewLeadId !== null) {
    await enqueue(
      { type: "lead.draft", leadId: previewLeadId },
      { delaySeconds: previewJobDelaySeconds },
    );
  }

  return { previewLeadId, rewriting: otherIds.length };
}

export async function rewriteNow(leadId: string): Promise<void> {
  const draft = await prepareDraft(leadId);

  if (draft === null) {
    return;
  }

  const { id: productId } = draft.product;
  const written = await writeInTurn(draft, {
    recordUsage: usageRecorder({ productId }),
    timeoutMs: previewTimeoutMs,
    tries: 1,
  });

  if (written === null) {
    return;
  }

  if (written.failure !== null) {
    await reportWriterFailure(written.failure, { leadId, productId });
  }

  await saveDraft(draft, written);
}
