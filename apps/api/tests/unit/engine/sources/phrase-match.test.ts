import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { matchesPhrase } from "../../../../src/engine/sources/phrase-match.js";

const word = fc.oneof(
  fc.constantFrom("to", "for", "with", "not", "orbit", "alternatives", "pricing", "used", "c++"),
  fc.constantFrom("notes", "ads", "calories", "agency", "overpriced", "overpricer"),
  fc.constantFrom("looks", "needer", "needs", "finder", "find", "price", "pricing"),
  fc.string({ unit: fc.constantFrom(..."adeginsé中7"), minLength: 1, maxLength: 7 }),
);
const words = fc.array(word, { minLength: 1, maxLength: 7 });
const anyText = fc.string({ unit: "grapheme", maxLength: 40 });

function apart(first: string, wordsBetween: number, last: string): string {
  return [first, ...Array.from({ length: wordsBetween }, () => "lorem"), last].join(" ");
}

describe("matchesPhrase", () => {
  it.each([
    ["alternative to Orbit", "Orbit alternatives?"],
    ["looking for a CRM", "We looked at every CRM"],
    ["orbit doesn't sync", "Why DOESN’T it sync with Orbit"],
    ["how to do this", "This is how to start"],
    ["cheaper alternative to Acme", "Anything cheaper than ac-me out there?"],
    ["cheaper than Turnip Gasket", "TurnipGasket raised its prices. Which tool do you use now?"],
    ["turnip gasket", "Turnip-Gasket"],
    ["turnipgasket", "turnip gasket"],
    ["gasket turnip", "TurnipGasket"],
    ["todo planner", "Planning my to do list"],
    ["meal planner for agencies", "Planning meals at my agency"],
    ["time tracking", "Which tracker times this?"],
    ["calorie tracker", "How do you track calories?"],
    ["ad tracker", "How do you track ads?"],
    ["notes app", "Which app is good for a quick note?"],
    ["price tracker", "How do you track competitor pricing?"],
    ["email finder", "How do I find emails of shop owners?"],
    ["alternative to Overpricer", "Overpricer is too expensive"],
    ["cheaper alternative", "Is there a cheap one? Any alternatives?"],
    ["orbit", "Orbit is great"],
    ["?!", "Orbit is great"],
  ])("finds %j in %j", (phrase, text) => {
    expect(matchesPhrase(phrase, text)).toBe(true);
  });

  it.each([
    ["alternative to Orbit", "an alternative view on pricing"],
    ["orbit without", "with Orbit"],
    ["use orbit", "us and Orbit"],
    ["how to do this", "This is how"],
    ["cheaper alternative to Acme", "Acme opened a second office in Lisbon"],
    ["orbit login crash", apart("orbit", 100, "login")],
    ["ad tracker", "Add tracking to a page"],
    ["notes app", "This app does not work"],
    ["notes app", "Maybe this app, maybe not"],
    ["alternative to Overpricer", "Everything in this town is overpriced"],
    ["overpriced Overpricer", "Overpricer opened a second office in Lisbon"],
    ["alternative to Finder", "I cannot find a good tool"],
    ["alternative to Needer", "This needs a better tool"],
    ["look up phone numbers", "The number is up"],
  ])("does not find %j in %j", (phrase, text) => {
    expect(matchesPhrase(phrase, text)).toBe(false);
  });

  it.each([
    { forms: ["calorie", "calories"] },
    { forms: ["cookie", "cookies"] },
    { forms: ["agency", "agencies"] },
    { forms: ["ad", "ads"] },
    { forms: ["bus", "buses"] },
    { forms: ["business", "businesses"] },
    { forms: ["study", "studies", "studied", "studying"] },
    { forms: ["plan", "plans", "planner", "planning"] },
  ])("takes $forms for the same word", ({ forms }) => {
    for (const phrase of forms) {
      expect(forms.filter((text) => matchesPhrase(phrase, text))).toEqual(forms);
    }
  });

  it.each([
    { phrase: "orbit", needed: 1 },
    { phrase: "orbit login", needed: 2 },
    { phrase: "orbit login crash", needed: 2 },
    { phrase: "orbit login crash phone", needed: 3 },
    { phrase: "orbit login crash phone today", needed: 4 },
  ])("needs $needed of the words in $phrase", ({ phrase, needed }) => {
    const firstWords = (count: number) => phrase.split(" ").slice(0, count).join(" ");

    expect(matchesPhrase(phrase, firstWords(needed))).toBe(true);
    expect(matchesPhrase(phrase, firstWords(needed - 1))).toBe(false);
  });

  it.each([
    { phrase: "orbit login", other: "login", words: 80 },
    { phrase: "alternative to orbit", other: "tool", words: 30 },
    { phrase: "orbit someone", other: "someone", words: 30 },
  ])("wants orbit and $other within $words words for $phrase", ({ phrase, other, words: size }) => {
    expect(matchesPhrase(phrase, apart("orbit", size - 2, other))).toBe(true);
    expect(matchesPhrase(phrase, apart("orbit", size - 1, other))).toBe(false);
  });

  it("finds a phrase that is longer than the window", () => {
    const phrase = ["orbit", ...Array.from({ length: 100 }, () => "for"), "login"].join(" ");

    expect(matchesPhrase(phrase, phrase)).toBe(true);
  });

  it("always finds a phrase in a text that contains it", () => {
    const phrases = fc.oneof(
      words.map((parts) => parts.join(" ")),
      anyText,
    );

    fc.assert(
      fc.property(phrases, anyText, anyText, (phrase, before, after) => {
        expect(matchesPhrase(phrase, `${before} ${phrase} ${after}`)).toBe(true);
      }),
    );
  });

  it("never depends on the order of the phrase's words", () => {
    const reordered = words.chain((parts) =>
      fc.record({
        parts: fc.constant(parts),
        shuffled: fc.shuffledSubarray(parts, { minLength: parts.length }),
        mentioned: fc.subarray(parts),
        separator: fc.constantFrom(" ", "-", ""),
      }),
    );

    fc.assert(
      fc.property(reordered, anyText, ({ parts, shuffled, mentioned, separator }, rest) => {
        const text = `${mentioned.join(separator)} ${rest}`;

        expect(matchesPhrase(shuffled.join(" "), text)).toBe(matchesPhrase(parts.join(" "), text));
      }),
    );
  });
});
