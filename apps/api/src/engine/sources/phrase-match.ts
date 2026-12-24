import { textTerms } from "../fingerprint.js";

const WINDOW_WORDS = 80;
const ONE_WORD_WINDOW_WORDS = 30;
const MIN_NEARBY = 2;
// Stands for any word that shows a lone distinctive word is meant as a product.
const CONTEXT = "";

function wordSet(words: string): ReadonlySet<string> {
  return new Set(words.split(" "));
}

const FUNCTION_WORDS = wordSet(
  "a an and any are as at be by can do does for from has have how i in is it me my of on or our " +
    "that the their there this to us we what when where which who with you your",
);

// Words that say someone wants, judges or compares a product, never which one.
const SEEKING_WORDS = wordSet(
  "affordable alternative alternatives app apps best better cheap cheaper cheapest compare " +
    "compared expensive free hate instead leave leaving looking option options overpriced " +
    "platform platforms pricey pricing recommend recommendation recommendations recommended " +
    "replace replaced replacement replacing service software solution suggest suggestion " +
    "suggestions switch switched switching tired tool tools versus vs",
);

const FILLER_WORDS = wordSet(
  "about advice all am anyone been but could dont every find forever get good hard help if im " +
    "just like many more much need no not really should so someone struggling takes than too use " +
    "using want was way were will without would",
);

const EVERYDAY_WORDS: ReadonlySet<string> = new Set([
  ...FUNCTION_WORDS,
  ...SEEKING_WORDS,
  ...FILLER_WORDS,
]);

const ENDING = /^(.{3,}?)(?:ing|ers|er|es|ed|s|e)$/u;
const FINAL_Y = /([^aeiou])y$/u;
const DOUBLED_END = /(?<=..)(\p{L})\1$/u;
const SHORT_PLURAL = /^(..)s$/u;

interface JoinedWords {
  joined: string;
  parts: string[];
}

interface PhraseNeeds {
  distinctive: ReadonlySet<string>;
  hasName: boolean;
  joined: ReadonlyMap<string, readonly JoinedWords[]>;
  context: ReadonlySet<string> | null;
  needed: number;
  windowWords: number;
}

function stem(word: string): string {
  return word
    .replace(ENDING, "$1")
    .replace(FINAL_Y, "$1i")
    .replace(DOUBLED_END, "$1")
    .replace(SHORT_PLURAL, "$1");
}

function joinedPairs(words: ReadonlySet<string>): JoinedWords[] {
  return [...words].flatMap((first) =>
    [...words]
      .filter((second) => second !== first)
      .map((second) => ({ joined: stem(first + second), parts: [stem(first), stem(second)] })),
  );
}

function phraseNeeds(phrase: string): PhraseNeeds {
  const all = textTerms(phrase);
  const meaningful = all.filter((word) => !FUNCTION_WORDS.has(word));
  const words = meaningful.length > 0 ? meaningful : all;
  const naming = words.filter((word) => !EVERYDAY_WORDS.has(word));
  const hasName = naming.length > 0;
  const core = new Set(hasName ? naming : words);
  const distinctive = new Set([...core].map(stem));
  const others = new Set(words.filter((word) => !core.has(word)).map(stem));
  const needsContext = distinctive.size === 1 && others.size > 0;
  const twoThirds = Math.ceil((distinctive.size * 2) / 3);

  return {
    distinctive,
    hasName,
    joined: Map.groupBy(joinedPairs(core), ({ joined }) => joined),
    context: needsContext ? others : null,
    needed: needsContext ? MIN_NEARBY : Math.min(distinctive.size, Math.max(MIN_NEARBY, twoThirds)),
    windowWords: Math.max(needsContext ? ONE_WORD_WINDOW_WORDS : WINDOW_WORDS, all.length),
  };
}

function foundIn(term: string, nextTerm: string | undefined, needs: PhraseNeeds): string[] {
  const { context, distinctive, hasName, joined } = needs;
  const word = stem(term);
  const withNext = nextTerm === undefined ? [] : [stem(term + nextTerm)];
  // "Not" and "notes" share a stem, but an everyday word never stands for a distinctive one.
  const isDistinctive = distinctive.has(word) && !(hasName && EVERYDAY_WORDS.has(term));
  const isContext =
    context !== null && (SEEKING_WORDS.has(term) || (context.has(word) && !isDistinctive));

  return [
    ...(isDistinctive ? [word] : []),
    ...withNext.filter((name) => distinctive.has(name)),
    ...(joined.get(word) ?? []).flatMap(({ parts }) => parts),
    ...(isContext ? [CONTEXT] : []),
  ];
}

export function matchesPhrase(phrase: string, text: string): boolean {
  const needs = phraseNeeds(phrase);
  const terms = textTerms(text);
  const lastFound = new Map<string, number>();

  if (needs.needed === 0) {
    return true;
  }

  for (const [position, term] of terms.entries()) {
    for (const word of foundIn(term, terms[position + 1], needs)) {
      lastFound.set(word, position);
    }

    const nearby = [...lastFound.values()].filter((last) => position - last < needs.windowWords);

    if (nearby.length >= needs.needed) {
      return true;
    }
  }

  return false;
}
