import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { cleanProfileText } from "../../../../src/engine/profile/profile-text.js";

describe("cleanProfileText", () => {
  it("returns one clean line without links, within its limit, for any text", () => {
    const text = fc
      .array(
        fc.oneof(
          fc.constantFrom("https://", "://", "www.", "WWW.", "\u200B", " ", "\n"),
          fc.string({ unit: "binary", maxLength: 10 }),
        ),
      )
      .map((parts) => parts.join(""));

    fc.assert(
      fc.property(text, fc.nat({ max: 60 }), (value, maxLength) => {
        const cleaned = cleanProfileText(value, maxLength);

        expect(cleaned.length).toBeLessThanOrEqual(maxLength);
        expect(cleaned).not.toMatch(/:\/\/|(?:^|\s)www\.|\s\s|^\s|\s$|\n/i);
        expect(cleanProfileText(cleaned, maxLength)).toBe(cleaned);
      }),
    );
  });
});
