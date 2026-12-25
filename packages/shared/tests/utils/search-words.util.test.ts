import { describe, expect, it } from "vitest";
import { searchWordStarts } from "../../src/utils/search-words.util.js";

describe("searchWordStarts", () => {
  it.each([
    ["", []],
    ["?! ...", []],
    ["clients pay late", [0, 8, 12]],
    ["  don\u2019t pay", [2, 8]],
    ["e-commerce, C++ & R", [0, 2, 12, 18]],
  ])("finds where the words of %j start", (text, starts) => {
    expect(searchWordStarts(text)).toEqual(starts);
  });
});
