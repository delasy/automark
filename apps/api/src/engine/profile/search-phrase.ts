import { queryTerms } from "../fingerprint.js";
import { profileConstants } from "./constants.js";

const OTHER_CHARACTERS = /[^\p{L}\p{M}\p{N}+#'\u2018\u2019\u201B]+/gu;
const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

export function storedPhrase(text: string): string | null {
  const phrase = text
    .normalize("NFKC")
    .toLowerCase()
    .normalize("NFKC")
    .replace(OTHER_CHARACTERS, " ")
    .trim();

  return LETTER_OR_DIGIT.test(phrase) && phrase.length <= profileConstants.phraseMaxLength
    ? phrase
    : null;
}

export function phraseKey(phrase: string): string {
  return queryTerms({ type: "phrase", phrase }).join(" ");
}

export function withoutRepeats(
  phrases: readonly string[],
  known: readonly string[] = [],
): string[] {
  const keys = new Set(["", ...known.map(phraseKey)]);

  return phrases.filter((phrase) => {
    const key = phraseKey(phrase);
    const isNew = !keys.has(key);
    keys.add(key);
    return isNew;
  });
}
