import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { matchesPhrase } from "../../../../src/engine/sources/phrase-match.js";

const word = fc.oneof(
  fc.constantFrom("to", "for", "with", "not", "orbit", "alternatives", "pricing", "used", "c++"),
  fc.string({ unit: fc.constantFrom(..."adeginsé中7"), minLength: 1, maxLength: 7 }),
);
const words = fc.array(word, { minLength: 1, maxLength: 7 });
const anyText = fc.string({ unit: "grapheme", maxLength: 40 });

describe("matchesPhrase", () => {
  it.each([
    ["alternative to Orbit", "Orbit alternatives?"],
    ["looking for a CRM", "We looked at every CRM"],
    ["orbit doesn't sync", "Why DOESN’T it sync with Orbit"],
    ["how to do this", "This is how"],
  ])("finds %j in %j", (phrase, text) => {
    expect(matchesPhrase(phrase, text)).toBe(true);
  });

  it.each([
    ["alternative to Orbit", "an alternative view on pricing"],
    ["orbit without", "with Orbit"],
    ["use orbit", "us and Orbit"],
    ["how to do this", "how is it"],
  ])("does not find %j in %j", (phrase, text) => {
    expect(matchesPhrase(phrase, text)).toBe(false);
  });

  it.each([
    { phrase: "orbit", needed: 1 },
    { phrase: "orbit login", needed: 2 },
    { phrase: "orbit login crash", needed: 2 },
    { phrase: "orbit login crash phone", needed: 2 },
    { phrase: "orbit login crash phone today", needed: 3 },
  ])("needs $needed of the words in $phrase", ({ phrase, needed }) => {
    const firstWords = (count: number) => phrase.split(" ").slice(0, count).join(" ");

    expect(matchesPhrase(phrase, firstWords(needed))).toBe(true);
    expect(matchesPhrase(phrase, firstWords(needed - 1))).toBe(false);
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
      }),
    );

    fc.assert(
      fc.property(reordered, anyText, ({ parts, shuffled, mentioned }, rest) => {
        const text = [...mentioned, rest].join(" ");

        expect(matchesPhrase(shuffled.join(" "), text)).toBe(matchesPhrase(parts.join(" "), text));
      }),
    );
  });
});
