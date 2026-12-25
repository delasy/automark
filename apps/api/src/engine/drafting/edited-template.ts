import type { MessageTemplate } from "@huglead/db";

const GENERATED_VERSION = 1;

export function isEditedTemplate({ version }: Pick<MessageTemplate, "version">): boolean {
  return version > GENERATED_VERSION;
}
