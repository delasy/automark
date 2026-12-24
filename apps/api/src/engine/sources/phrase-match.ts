import { queryTerms } from "../fingerprint.js";

const FUNCTION_WORDS: ReadonlySet<string> = new Set(
  (
    "a an and any are as at be by can do does for from has have how i in is it me my of on or our " +
    "that the their there this to us we what when where which who with you your"
  ).split(" "),
);
const WORD_WITH_ENDING = /^(.{3,}?)(?:ing|es|ed|s|e)$/u;
const MIN_SHARED_WORDS = 2;

function wordsOf(text: string): string[] {
  return queryTerms({ type: "phrase", phrase: text });
}

function reduced(words: readonly string[]): Set<string> {
  return new Set(words.map((word) => word.replace(WORD_WITH_ENDING, "$1")));
}

export function matchesPhrase(phrase: string, text: string): boolean {
  const words = wordsOf(phrase);
  const meaningful = words.filter((word) => !FUNCTION_WORDS.has(word));
  const wanted = reduced(meaningful.length > 0 ? meaningful : words);
  const needed = Math.min(wanted.size, Math.max(MIN_SHARED_WORDS, Math.ceil(wanted.size / 2)));
  const found = reduced(wordsOf(text));

  return [...wanted].filter((word) => found.has(word)).length >= needed;
}
