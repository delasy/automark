import type { MessageTemplate } from "@huglead/db";
import { isEditedTemplate } from "../drafting/edited-template.js";

export function describeTemplate(template: MessageTemplate) {
  const { channel, instructions, text, version } = template;
  return { channel, text, instructions, version, in_use: isEditedTemplate(template) };
}
