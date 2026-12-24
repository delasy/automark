import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { storedPhrase } from "../../../../src/engine/profile/search-phrase.js";

describe("storedPhrase", () => {
  it.each([
    ['  "Alternative   to\tOrbit" ', "alternative to orbit"],
    ["from:robin -ads (C++ OR C#)", "from robin ads c++ or c#"],
    ["Orbit doesn't ＷＯＲＫ, why?!", "orbit doesn't work why"],
    ["wie löst ihr das 2x", "wie löst ihr das 2x"],
    ["+ # ' \u0301", null],
    ["", null],
    ["a".repeat(100), "a".repeat(100)],
    [`${"a".repeat(50)}. ${"b".repeat(50)}`, null],
  ])("turns %j into %j", (text, phrase) => {
    expect(storedPhrase(text)).toBe(phrase);
  });

  it("holds only plain words for any text, and stays the same when reduced again", () => {
    const text = fc
      .array(
        fc.oneof(
          fc.constantFrom("İ", "Σ", "ﬁ", "½", "'", "’", '"', "-", ":", "+", "#", "\u0301", " "),
          fc.string({ unit: "binary", maxLength: 4 }),
          fc.string({ unit: "grapheme", maxLength: 4 }),
        ),
        { maxLength: 20 },
      )
      .map((parts) => parts.join(""));

    fc.assert(
      fc.property(text, (value) => {
        const phrase = storedPhrase(value);

        if (phrase !== null) {
          expect(phrase).toMatch(/^[\p{L}\p{M}\p{N}+#'‘’‛]+(?: [\p{L}\p{M}\p{N}+#'‘’‛]+)*$/u);
          expect(phrase).toMatch(/[\p{L}\p{N}]/u);
          expect(phrase.length).toBeLessThanOrEqual(100);
          expect(storedPhrase(phrase)).toBe(phrase);
        }
      }),
      { numRuns: 1000 },
    );
  });
});
