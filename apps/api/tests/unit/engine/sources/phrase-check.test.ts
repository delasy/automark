import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { textTerms } from "../../../../src/engine/fingerprint.js";
import { searchWords } from "../../../../src/engine/sources/phrase-check.js";

const word = fc.oneof(
  fc.string({ unit: fc.constantFrom(..."abnoxyzéüж中7"), minLength: 1, maxLength: 6 }),
  fc.constantFrom("c++", "c#", "doesn't", "doesn’t"),
);
const punctuation = fc.string({ unit: fc.constantFrom(...' .,!?:;()"-/…'), minLength: 1 });

const phraseInText = fc.array(word, { minLength: 1, maxLength: 6 }).chain((words) =>
  fc.record({
    phrase: fc.constant(words.join(" ")),
    text: fc
      .tuple(
        fc.shuffledSubarray(words, { minLength: words.length }),
        fc.array(fc.record({ before: punctuation, upper: fc.boolean() }), {
          minLength: words.length,
          maxLength: words.length,
        }),
      )
      .map(([shuffled, styles]) =>
        styles
          .map(({ before, upper }, index) => {
            const term = shuffled[index] ?? "";
            return before + (upper ? term.toUpperCase() : term);
          })
          .join(" "),
      ),
  }),
);

const operator = fc.constantFrom(
  "OR",
  "AND",
  "NOT",
  "-login",
  '"orbit login"',
  "(orbit OR login)",
  "from:robin_example",
  "since:2026-12-20",
  "since_id:1",
  "#orbit",
  "@robin_example",
  "$ORBIT",
  "+orbit",
  "?",
);
const phraseWithOperators = fc
  .array(fc.oneof(word, operator, fc.string({ unit: "grapheme" })), { minLength: 1 })
  .map((parts) => parts.join(" "));

describe("searchWords", () => {
  it("keeps the words in order, in lower case", () => {
    expect(searchWords('"Orbit" doesn’t WORK: (C++ OR C#) -login')).toBe(
      "orbit doesn't work c++ or c# login",
    );
  });

  it("never sends a search operator", () => {
    fc.assert(
      fc.property(phraseWithOperators, (phrase) => {
        expect(searchWords(phrase)).not.toMatch(/[":()@$?_-]|(?:^|\s)[+#']|\b(?:OR|AND|NOT)\b/);
      }),
    );
  });

  it("sends every word of the phrase", () => {
    fc.assert(
      fc.property(phraseInText, ({ phrase, text }) => {
        expect(textTerms(searchWords(text)).toSorted()).toEqual(textTerms(phrase).toSorted());
      }),
    );
  });
});
