import { describe, expect, it } from "vitest";
import { firstLetterOf, initialsOf } from "../../src/lib/initials";

describe("initialsOf", () => {
  it("takes the first letter of the first two words", () => {
    expect(initialsOf("ada  lovelace king")).toBe("AL");
  });

  it("takes the first two letters of a single word", () => {
    expect(initialsOf("  grace ")).toBe("GR");
  });

  it("falls back to a question mark for a blank name", () => {
    expect(initialsOf("   ")).toBe("?");
  });
});

describe("firstLetterOf", () => {
  it.each([
    ["ada lovelace", "A"],
    ["  (élan) studio", "É"],
    ["🚀 rocket", "R"],
    ["42 north", "4"],
    ["—", "?"],
  ])("takes the first letter or digit of %s", (name, letter) => {
    expect(firstLetterOf(name)).toBe(letter);
  });
});
