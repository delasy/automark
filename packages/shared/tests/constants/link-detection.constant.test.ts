import { describe, expect, it } from "vitest";
import { linkTlds } from "../../src/constants/link-detection.constant.js";

describe("linkTlds", () => {
  it("only contains lowercase alphanumeric labels so joining them into a regex is safe", () => {
    expect(linkTlds.length).toBeGreaterThan(0);

    for (const tld of linkTlds) {
      expect(tld).toMatch(/^[a-z0-9]+$/);
    }
  });

  it("contains no duplicate entries", () => {
    expect(new Set(linkTlds).size).toBe(linkTlds.length);
  });
});
