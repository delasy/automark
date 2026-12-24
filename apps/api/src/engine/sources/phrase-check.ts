import { textTerms } from "../fingerprint.js";

const CURLY_APOSTROPHES = /[\u2018\u2019\u201B\u02BC]/g;
const WORDS = /[\p{L}\p{N}][\p{L}\p{M}\p{N}+#']*/gu;

export function searchWords(phrase: string): string {
  const text = phrase.normalize("NFKC").toLowerCase().replace(CURLY_APOSTROPHES, "'");
  return Array.from(text.matchAll(WORDS), ([word]) => word).join(" ");
}

export function containsPhrase(text: string, phrase: string): boolean {
  const found = new Set(textTerms(text));
  return textTerms(phrase).every((term) => found.has(term));
}
