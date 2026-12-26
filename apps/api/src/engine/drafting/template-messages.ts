import type { Company, MessageChannel } from "@huglead/db";
import type { TemplateVariable } from "@huglead/shared/constants";
import type { TemplateIssueDto } from "@huglead/shared/dtos";
import { fillTemplate } from "@huglead/shared/utils";
import { type LeadChannel, leadChannels } from "./channels.js";
import { disclosureFor } from "./own-disclosure.js";
import type { OwnTemplate } from "./own-template.js";
import { type TemplateLead, type TemplateValues, templateValuesOf } from "./template-values.js";

export interface TemplateMessage extends Pick<LeadChannel, "channel" | "sendTo"> {
  subject: string | null;
  text: string;
}

export interface TemplateMessages {
  isDisclosureAdded: boolean;
  issue: TemplateIssueDto | null;
  messages: TemplateMessage[];
}

const VALUE_PLACE = "…";
const PRIVATE_FIRST = ["direct", "reply", "email"] as const satisfies readonly MessageChannel[];

function inOrder(channels: readonly LeadChannel[]): LeadChannel[] {
  return channels.toSorted(
    (left, right) => PRIVATE_FIRST.indexOf(left.channel) - PRIVATE_FIRST.indexOf(right.channel),
  );
}

function filledWith(
  template: string,
  values: TemplateValues,
): { missing: TemplateVariable[]; text: string } {
  const missing = new Set<TemplateVariable>();
  const text = fillTemplate(template, (variable, fallback) => {
    const value = values[variable] ?? fallback;

    if (value === null) {
      missing.add(variable);
      return "";
    }

    return value;
  });

  return { missing: [...missing], text };
}

function knownSubject(subject: string | null, values: TemplateValues): string | null {
  if (subject === null) {
    return null;
  }

  const { missing, text } = filledWith(subject, values);
  return missing.length === 0 ? text : null;
}

export function templateMessagesOf(
  lead: TemplateLead,
  company: Pick<Company, "name"> | undefined,
  { product, senderName, subject, text: template }: OwnTemplate,
): TemplateMessages {
  const values = templateValuesOf(lead, company, senderName);
  const { missing, text: filled } = filledWith(template, values);

  if (missing.length > 0) {
    return {
      isDisclosureAdded: false,
      issue: { missing, tooLong: [] },
      messages: [],
    };
  }

  const disclosure = disclosureFor(
    fillTemplate(template, (variable, fallback) =>
      values[variable] === null && fallback !== null ? fallback : VALUE_PLACE,
    ),
    product,
  );
  const written = inOrder(leadChannels(lead)).map(({ channel, maxLength, sendTo }) => ({
    channel,
    maxLength,
    sendTo,
    subject: channel === "email" ? knownSubject(subject, values) : null,
    text: channel === "reply" && disclosure !== null ? `${filled}\n\n${disclosure}` : filled,
  }));
  const tooLong = written.filter(({ maxLength, text }) => text.length > maxLength);
  const messages = written.filter(({ maxLength, text }) => text.length <= maxLength);

  return {
    isDisclosureAdded: messages.some(({ text }) => text !== filled),
    issue:
      tooLong.length === 0
        ? null
        : {
            missing: [],
            tooLong: tooLong.map(({ channel, maxLength, text }) => ({
              channel,
              length: text.length,
              maxLength,
            })),
          },
    messages: messages.map(({ channel, sendTo, subject: shown, text }) => ({
      channel,
      sendTo,
      subject: shown,
      text,
    })),
  };
}
