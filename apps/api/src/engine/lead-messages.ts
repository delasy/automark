import {
  type Company,
  type LeadStatus,
  type LeadWithContext,
  MessageChannel,
  type Product,
} from "@huglead/db";
import type { TemplateIssueDto } from "@huglead/shared/dtos";
import { leadChannels } from "./drafting/channels.js";
import { type OwnTemplate, ownTemplateOf } from "./drafting/own-template.js";
import { type TemplateMessage, templateMessagesOf } from "./drafting/template-messages.js";
import { companiesOf } from "./enrichment/company.js";

export interface ChannelMessage {
  channel: MessageChannel;
  sendTo: string | null;
  subject: string | null;
  templateVersion: number | null;
  text: string;
}

export interface MessagesInUse {
  bestChannel: MessageChannel | null;
  isDisclosureAdded: boolean;
  issue: TemplateIssueDto | null;
  messages: ChannelMessage[];
}

const BEFORE_MESSAGES: ReadonlySet<LeadStatus> = new Set(["new", "hidden"]);
const USED: ReadonlySet<LeadStatus> = new Set(["contacted", "replied", "meeting", "won"]);

function addressesOf(lead: LeadWithContext): Map<MessageChannel, string | null> {
  return new Map(leadChannels(lead).map(({ channel, sendTo }) => [channel, sendTo]));
}

export function storedMessagesOf(lead: LeadWithContext): ChannelMessage[] {
  const addresses = addressesOf(lead);
  const bestFirst = Object.values(MessageChannel).toSorted(
    (left, right) => Number(right === lead.channel) - Number(left === lead.channel),
  );

  return bestFirst.flatMap((channel) => {
    const message = lead.messages[channel];
    return message === undefined
      ? []
      : [{ ...message, channel, sendTo: addresses.get(channel) ?? null }];
  });
}

export function isUsed({
  sentChannel,
  status,
}: Pick<LeadWithContext, "sentChannel" | "status">): boolean {
  return sentChannel !== null || USED.has(status);
}

function sentMessageOf(
  lead: LeadWithContext,
  written: readonly TemplateMessage[],
): ChannelMessage[] {
  const { messages, sentChannel, sentText } = lead;

  if (sentChannel === null || sentText === null) {
    return [];
  }

  const known = [
    messages[sentChannel],
    written.find(({ channel }) => channel === sentChannel),
  ].find((message) => message?.text === sentText);

  return [
    {
      channel: sentChannel,
      sendTo: addressesOf(lead).get(sentChannel) ?? null,
      subject: known?.subject ?? null,
      templateVersion: null,
      text: sentText,
    },
  ];
}

export function messagesInUse(
  lead: LeadWithContext,
  company: Pick<Company, "name"> | undefined,
  template: OwnTemplate | null,
): MessagesInUse {
  if (template === null) {
    return {
      bestChannel: lead.channel,
      isDisclosureAdded: false,
      issue: null,
      messages: storedMessagesOf(lead),
    };
  }

  if (BEFORE_MESSAGES.has(lead.status) || (isUsed(lead) && lead.sentText === null)) {
    return { bestChannel: null, isDisclosureAdded: false, issue: null, messages: [] };
  }

  const {
    isDisclosureAdded,
    issue,
    messages: written,
  } = templateMessagesOf(lead, company, template);
  const unsent = written
    .filter(({ channel }) => channel !== lead.sentChannel)
    .map((message) => ({ ...message, templateVersion: null }));

  return {
    bestChannel: written[0]?.channel ?? null,
    isDisclosureAdded,
    issue,
    messages: [...sentMessageOf(lead, written), ...unsent],
  };
}

export async function messagesInUseOf(
  leads: readonly LeadWithContext[],
  product: Product | null,
): Promise<(lead: LeadWithContext) => MessagesInUse> {
  const template = await ownTemplateOf(product);
  const companies = template === null ? null : await companiesOf(leads);

  return (lead) => messagesInUse(lead, companies?.get(lead.id), template);
}
