import { companySizes, targetLocations } from "@huglead/shared/constants";
import { describe, expect, it } from "vitest";
import { companySizeLabel, isRegion, matchesPlace } from "../../src/lib/targeting-labels";

function found(needle: string): string[] {
  return targetLocations.filter((place) => matchesPlace(place, needle));
}

describe("companySizeLabel", () => {
  it("writes the sizes the way people read them", () => {
    expect(companySizes.map(companySizeLabel)).toEqual([
      "1\u201310",
      "11\u201350",
      "51\u2013200",
      "201\u2013500",
      "501\u20131,000",
      "1,001\u20135,000",
      "5,001\u201310,000",
      "10,001+",
    ]);
  });
});

describe("matchesPlace", () => {
  it("finds a place by the start of any of its words", () => {
    expect(found("north")).toEqual(["North America", "North Korea", "North Macedonia"]);
    expect(found("kingdom")).toEqual(["United Kingdom"]);
    expect(found("ingdom")).toEqual([]);
  });

  it.each([
    ["uk", "United Kingdom"],
    ["gb", "United Kingdom"],
    ["us", "United States"],
    ["usa", "United States"],
    ["uae", "United Arab Emirates"],
    ["de", "Germany"],
  ])("finds what people type for short: %s", (needle, place) => {
    expect(found(needle)).toContain(place);
  });
});

describe("isRegion", () => {
  it("tells a region from a country", () => {
    expect(isRegion("Europe")).toBe(true);
    expect(isRegion("Germany")).toBe(false);
  });
});
