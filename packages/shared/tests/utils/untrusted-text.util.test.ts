import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { cleanUntrustedText } from "../../src/utils/untrusted-text.util.js";

const tagCharacters = String.fromCodePoint(0xe0069, 0xe0067, 0xe006e);

describe("cleanUntrustedText", () => {
  it.each([
    ["zero-width characters", "or\u200Bb\u2060it\uFEFF", "orbit"],
    ["bidirectional controls", "\u202Eorbit\u2066", "orbit"],
    ["tag characters", `orbit${tagCharacters}`, "orbit"],
    ["variation selectors", `orbit\uFE0F${String.fromCodePoint(0xe0100)}`, "orbit"],
    ["control characters except newline and tab", "\u0007or\r\n\tbit\u009F", "or\n\tbit"],
    ["lone surrogates", "or\uD83Dbit\uDE00", "orbit"],
    ["a decomposed accent, also behind an invisible character", "e\u200B\u0301", "\u00E9"],
    ["surrounding whitespace", " \n orbit \t", "orbit"],
  ])("cleans %s", (_case, text, cleaned) => {
    expect(cleanUntrustedText(text, 100)).toBe(cleaned);
  });

  it("keeps a surrogate pair whole at the cut", () => {
    expect(cleanUntrustedText("ab😀", 3)).toBe("ab");
    expect(cleanUntrustedText("ab😀", 4)).toBe("ab😀");
  });

  it("returns well-formed NFC text within the limit for any input", () => {
    fc.assert(
      fc.property(fc.string({ unit: "binary" }), fc.nat({ max: 20 }), (text, maxLength) => {
        const cleaned = cleanUntrustedText(text, maxLength);

        expect(cleaned.length).toBeLessThanOrEqual(maxLength);
        expect(cleaned.isWellFormed()).toBe(true);
        expect(cleaned).toBe(cleaned.normalize("NFC"));
      }),
    );
  });
});
