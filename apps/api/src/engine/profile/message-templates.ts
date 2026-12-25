import type { MessageChannel } from "@huglead/db";
import { containsLink } from "@huglead/shared/utils";
import { placeholderPattern } from "../drafting/constants.js";
import { cleanUntrustedText } from "../untrusted-text.js";
import { profileConstants } from "./constants.js";

export interface TemplateDraft {
  instructions: string;
  text: string;
}

const defaultTemplates: Readonly<Record<MessageChannel, TemplateDraft>> = {
  reply: {
    text: 'Sounds like {signal}. We built something for exactly that: {offer}. Want the short version? A "yes" is enough.',
    instructions:
      "Open with their situation, in their words. Casual, one useful point, under 280 characters. End by asking for a one-word reply. No link. Leave out anything you do not know.",
  },
  direct: {
    text: 'Hi {first_name}, I saw {signal}. We might be able to help: {offer}. Want me to send how it works? A "yes" is enough.',
    instructions:
      "Open with their situation. Friendly and short, under 300 characters. Offer something useful, then ask for a one-word reply. No link. Drop the name if it is unknown.",
  },
  email: {
    text: [
      "Hi {first_name},",
      "I saw {signal}.",
      "We might be able to help: {offer}. I can send a short example for your case, no call needed.",
      'Want it? Just reply "yes".',
    ].join("\n\n"),
    instructions:
      "Subject under 6 words, about their situation. Plain text, under 120 words. Offer something useful, then ask for a one-word reply. No link. Drop the name if it is unknown.",
  },
};

function hasBraceOrLink(text: string): boolean {
  return /[{}]/.test(text) || text.split(/\s+/).some((word) => containsLink(word));
}

function isUsableText(channel: MessageChannel, text: string): boolean {
  return (
    text.includes("{signal}") &&
    text.length <= profileConstants.templateTextMaxLength[channel] &&
    !hasBraceOrLink(text.replace(placeholderPattern, " "))
  );
}

function isUsableInstructions(instructions: string): boolean {
  return (
    instructions !== "" &&
    instructions.length <= profileConstants.templateInstructionsMaxLength &&
    !hasBraceOrLink(instructions)
  );
}

export function templateOrDefault(
  channel: MessageChannel,
  draft: TemplateDraft | undefined,
): TemplateDraft {
  const text = cleanUntrustedText(draft?.text ?? "", Infinity);
  const instructions = cleanUntrustedText(draft?.instructions ?? "", Infinity);

  return isUsableText(channel, text) && isUsableInstructions(instructions)
    ? { instructions, text }
    : defaultTemplates[channel];
}
