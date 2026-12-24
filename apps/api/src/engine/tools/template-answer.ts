import type { MessageTemplate } from "@huglead/db";

export function describeTemplate({ channel, instructions, text, version }: MessageTemplate) {
  return { channel, text, instructions, version };
}
