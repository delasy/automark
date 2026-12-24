import { textTerms } from "../fingerprint.js";

const FUNCTION_WORDS: ReadonlySet<string> = new Set(
  (
    "a an and any are as at be by can do does for from has have how i in is it me my of on or our " +
    "that the their there this to us we what when where which who with you your"
  ).split(" "),
);
const WORD_WITH_ENDING = /^(.{3,}?)(?:ing|es|ed|s|e)$/u;
const MIN_SHARED_WORDS = 2;

function reduced(words: readonly string[]): Set<string> {
  return new Set(words.map((word) => word.replace(WORD_WITH_ENDING, "$1")));
}

export function matchesPhrase(phrase: string, text: string): boolean {
  const words = textTerms(phrase);
  const meaningful = words.filter((word) => !FUNCTION_WORDS.has(word));
  const wanted = reduced(meaningful.length > 0 ? meaningful : words);
  const needed = Math.min(wanted.size, Math.max(MIN_SHARED_WORDS, Math.ceil(wanted.size / 2)));
  const found = reduced(textTerms(text));

  return [...wanted].filter((word) => found.has(word)).length >= needed;
}
