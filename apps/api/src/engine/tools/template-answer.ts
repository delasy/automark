import type { MessageTemplate } from "@huglead/db";
import { isEditedTemplate } from "../drafting/edited-template.js";

export function describeTemplate({ channel, instructions, text, version }: MessageTemplate) {
  return { channel, text, instructions, version, in_use: isEditedTemplate({ version }) };
}
