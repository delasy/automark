import { cleanUntrustedText } from "@huglead/shared/utils";

export { cleanUntrustedText };
export const FIELD_MAX_LENGTH = 300;

const LINKS = /(?:[a-z][a-z\d+.-]{0,30}:\/\/|www\.)\S*/gi;
const WHITESPACE = /\s+/g;

export function cleanUntrustedField(value: string | null | undefined): string | null {
  return cleanUntrustedText(value ?? "", FIELD_MAX_LENGTH) || null;
}

export function withoutLinks(text: string): string {
  return text.replace(LINKS, "").replace(WHITESPACE, " ").trim();
}
