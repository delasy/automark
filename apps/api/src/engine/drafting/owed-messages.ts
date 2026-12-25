import { type MessageTemplate, type Product, repositories, type UnsentLead } from "@huglead/db";
import { chunksOf } from "../chunks.js";
import { enqueueTogether, MAX_MESSAGES_PER_BATCH } from "../enqueue.js";
import { draftingConstants } from "./constants.js";

type TemplateVersion = Pick<MessageTemplate, "channel" | "version">;

const { checkedLeads, owedAtOnce, owedSecondsApart } = draftingConstants;

export function isOutdated(
  channel: string,
  templateVersion: number,
  templates: readonly TemplateVersion[],
): boolean {
  return templates.some(
    (template) => template.channel === channel && template.version > templateVersion,
  );
}

function isUnwritten({ messages }: Pick<UnsentLead, "messages">): boolean {
  return Object.keys(messages).length === 0;
}

export function owesMessage(
  { messages }: Pick<UnsentLead, "messages">,
  templates: readonly TemplateVersion[],
): boolean {
  return (
    isUnwritten({ messages }) ||
    Object.entries(messages).some(([channel, { templateVersion }]) =>
      isOutdated(channel, templateVersion, templates),
    )
  );
}

export async function queueOwedMessages({ id: productId }: Pick<Product, "id">): Promise<void> {
  const [leads, templates] = await Promise.all([
    repositories.lead.listUnsent({ limit: checkedLeads, productId }),
    repositories.messageTemplate.listByProductId(productId),
  ]);
  const owing = leads.filter((lead) => owesMessage(lead, templates));
  const unwritten = new Set(
    owing
      .filter(isUnwritten)
      .slice(0, owedAtOnce)
      .map(({ id }) => id),
  );
  const queued = owing.filter((lead) => !isUnwritten(lead) || unwritten.has(lead.id));

  await repositories.lead.moveStatus([...unwritten], { from: "ready", to: "new" });

  const drafts = queued.map(({ id: leadId }, index) => ({
    body: { type: "lead.draft", leadId } as const,
    delaySeconds: index * owedSecondsApart,
  }));

  for (const batch of chunksOf(drafts, MAX_MESSAGES_PER_BATCH)) {
    await enqueueTogether(batch);
  }
}
