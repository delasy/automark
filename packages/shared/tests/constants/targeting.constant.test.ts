import { describe, expect, it } from "vitest";
import {
  companyLegalForms,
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

describe("company legal forms", () => {
  it("are listed once, in small letters and without the dots and spaces of a typed name", () => {
    expect(new Set(companyLegalForms).size).toBe(companyLegalForms.length);
    expect(companyLegalForms.filter((form) => /[\s.,]|\p{Lu}/u.test(form))).toEqual([]);
  });
});
