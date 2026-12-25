import type { MessageTemplate } from "@huglead/db";

const GENERATED_VERSION = 1;

export function isEditedTemplate({
  instructions,
  text,
  version,
}: Pick<MessageTemplate, "instructions" | "text" | "version">): boolean {
  return version > GENERATED_VERSION && `${text}${instructions}` !== "";
}
