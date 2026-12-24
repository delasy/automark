import { cleanUntrustedText } from "../untrusted-text.js";

const LINK_WORD = /:\/\/|\bwww\./i;

export function cleanProfileText(text: string, maxLength: number): string {
  const words = cleanUntrustedText(text, Infinity).split(/\s+/);
  const withoutLinks = words.filter((word) => !LINK_WORD.test(word)).join(" ");

  return cleanUntrustedText(withoutLinks, maxLength).trimEnd();
}
