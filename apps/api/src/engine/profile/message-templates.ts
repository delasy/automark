import { MessageChannel, type Product, repositories } from "@huglead/db";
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
    text: "About {signal}: I work on a tool for that, so I'm biased. {offer}. Happy to answer questions here.",
    instructions:
      "Answer what they asked first, in a sentence or two. Casual, under 280 characters. Say plainly that the product is yours. No link. Leave out anything you do not know.",
  },
  direct: {
    text: "Hi {first_name}, about {signal}: I work on a tool for that. {offer}. How do you handle it today?",
    instructions:
      "Short and casual, like a note to a colleague, under 300 characters. Pick one detail they mentioned. No link. Drop the name if it is unknown.",
  },
  email: {
    text: [
      "Hi {first_name},",
      "I'm writing about {signal}.",
      "I work on a tool for that: {offer}.",
      "How do you handle it today?",
    ].join("\n\n"),
    instructions:
      "Subject under 6 words, about their situation. Plain text, under 120 words, like a note to one person. Pick one detail they mentioned. No link. Drop the name if it is unknown.",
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

export async function createTemplates(
  { id: productId, organizationId }: Product,
  drafts?: Record<MessageChannel, TemplateDraft>,
): Promise<void> {
  await repositories.messageTemplate.createMissing(
    Object.values(MessageChannel).map((channel) => ({
      ...templateOrDefault(channel, drafts?.[channel]),
      channel,
      productId,
      organizationId,
    })),
  );
}
