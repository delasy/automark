import {
  LeadStatus,
  repositories,
  type LeadUpdate,
  type LeadWithContext,
  type MessageTemplate,
  type Product,
  type SignalGradeWithSignal,
} from "@huglead/db";
import { leadChannels, type LeadChannel } from "./channels.js";
import { draftingConstants } from "./constants.js";
import { isEditedTemplate } from "./edited-template.js";
import type { WrittenMessages } from "./write-messages.js";

export interface MessageTask extends LeadChannel {
  template: Pick<MessageTemplate, "instructions" | "text" | "version">;
}

export interface LeadDraft {
  grade: SignalGradeWithSignal | undefined;
  lead: LeadWithContext;
  product: Product;
  tasks: MessageTask[];
  templates: MessageTemplate[];
}

const { untemplatedMaxLength } = draftingConstants;

function messageTask(channel: LeadChannel, template: MessageTask["template"]): MessageTask {
  const maxLength = isEditedTemplate(template)
    ? channel.maxLength
    : Math.min(channel.maxLength, untemplatedMaxLength[channel.channel]);

  return { ...channel, maxLength, template };
}

function messageTasks(lead: LeadWithContext, templates: readonly MessageTemplate[]): MessageTask[] {
  return leadChannels(lead).flatMap((channel) => {
    const template = templates.find((candidate) => candidate.channel === channel.channel);
    const written = lead.messages[channel.channel];

    return template === undefined || written?.templateVersion === template.version
      ? []
      : [messageTask(channel, template)];
  });
}

export async function prepareDraft(leadId: string): Promise<LeadDraft | null> {
  const lead = await repositories.lead.findById(leadId);

  if (lead === null || (lead.status !== "new" && lead.status !== "ready")) {
    return null;
  }

  const [product, templates, grades] = await Promise.all([
    repositories.product.findById(lead.productId),
    repositories.messageTemplate.listByProductId(lead.productId),
    repositories.signalGrade.listByLeadIds([lead.id]),
  ]);
  const tasks = messageTasks(lead, templates);

  if (product === null || (tasks.length === 0 && lead.status === "ready")) {
    return null;
  }

  const grade = grades.find(({ signalId }) => signalId === lead.topSignalId);
  return { grade, lead, product, tasks, templates };
}

export async function markReady(
  { id: leadId, organizationId }: Pick<LeadWithContext, "id" | "organizationId">,
  data: Pick<LeadUpdate, "channel" | "channelReason" | "messages"> = {},
): Promise<void> {
  const ready = { ...data, status: LeadStatus.ready };

  if (await repositories.lead.updateIfStatus(leadId, ["new"], ready)) {
    await repositories.leadEvent.append({ organizationId, leadId, type: "ready" });
  }
}

export async function saveDraft(
  { lead }: LeadDraft,
  { best, messages: written }: WrittenMessages,
): Promise<void> {
  const chosen = lead.channel === null ? best : null;
  const messages = { ...lead.messages, ...written };

  if (Object.keys(messages).length === 0) {
    return;
  }

  if (lead.status === "ready") {
    if (chosen !== null) {
      await repositories.lead.updateIfStatus(lead.id, ["ready"], chosen);
    }

    await repositories.lead.saveReadyMessages(lead.id, written);
    return;
  }

  await markReady(lead, { ...chosen, messages });
}

export async function hasNewerTemplate({ product, templates }: LeadDraft): Promise<boolean> {
  const versions = new Map(templates.map(({ channel, version }) => [channel, version]));
  const current = await repositories.messageTemplate.listByProductId(product.id);

  return current.some(({ channel, version }) => versions.get(channel) !== version);
}
