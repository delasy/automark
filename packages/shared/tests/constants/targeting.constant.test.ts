import { describe, expect, it } from "vitest";
import {
  targetCountries,
  targetLocations,
  targetRegions,
} from "../../src/constants/targeting.constant.js";

const regionNames = new Intl.DisplayNames("en", { fallback: "none", type: "region" });

describe("target locations", () => {
  it("name every place once, so that a stored name means one place", () => {
    expect(new Set(targetLocations).size).toBe(targetRegions.length + targetCountries.length);
  });

  it("give every country its own real code", () => {
    const codes = targetCountries.map(({ code }) => code);

    expect(new Set(codes).size).toBe(codes.length);
    expect(codes.filter((code) => regionNames.of(code) === undefined)).toEqual([]);
  });
});
