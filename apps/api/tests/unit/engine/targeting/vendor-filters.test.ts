import { companySizes, industries, targetLocations } from "@huglead/shared/constants";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  VENDOR_COMPANY_SIZES,
  VENDOR_INDUSTRIES,
  vendorCompanySizes,
  vendorIndustries,
  vendorLocations,
} from "../../../../src/engine/targeting/vendor-filters.js";

describe("the vendor's words for the chosen industries", () => {
  it("names each one, without a duplicate", () => {
    expect(vendorIndustries(["Software", "Healthcare"])).toEqual([
      "Hospitals and Health Care",
      "Medical Practices",
      "Software Development",
      "Technology, Information and Internet",
    ]);
  });

  it.each(["Other", "Energy and environment", "Sports and fitness"])(
    "sends no filter when %s is chosen too, which the vendor has no name for",
    (industry) => {
      expect(vendorIndustries(["Software", industry])).toEqual([]);
    },
  );

  it("sends no filter for nothing or an unknown one", () => {
    expect(vendorIndustries([])).toEqual([]);
    expect(vendorIndustries(["Basket weaving"])).toEqual([]);
  });

  it("only ever uses names the vendor knows", () => {
    fc.assert(
      fc.property(fc.subarray([...industries]), (chosen) => {
        const names: readonly string[] = VENDOR_INDUSTRIES;
        expect(vendorIndustries(chosen).filter((name) => !names.includes(name))).toEqual([]);
      }),
    );
  });
});

describe("the vendor's codes for the chosen sizes", () => {
  it("has one for every size, smallest first", () => {
    expect(vendorCompanySizes(companySizes)).toEqual(VENDOR_COMPANY_SIZES);
    expect(vendorCompanySizes(["10001+", "11-50"])).toEqual(["11_50", "10001"]);
    expect(vendorCompanySizes([])).toEqual([]);
  });
});

describe("the countries of the chosen places", () => {
  it("lists the largest countries of a region first", () => {
    expect(vendorLocations(["Europe"])).toEqual([
      "Germany",
      "United Kingdom",
      "France",
      "Italy",
      "Spain",
      "Netherlands",
      "Switzerland",
      "Poland",
      "Sweden",
      "Belgium",
    ]);
  });

  it("takes turns when several places are chosen", () => {
    expect(vendorLocations(["North America", "Europe", "Japan"])).toEqual([
      "United States",
      "Germany",
      "Japan",
      "Canada",
      "United Kingdom",
      "France",
      "Italy",
      "Spain",
      "Netherlands",
      "Switzerland",
    ]);
  });

  it("names a country once that is chosen with its region", () => {
    expect(vendorLocations(["United States", "North America"])).toEqual([
      "United States",
      "Canada",
    ]);
  });

  it("names a country for every place, and never more than ten", () => {
    fc.assert(
      fc.property(fc.subarray([...targetLocations]), (chosen) => {
        const locations = vendorLocations(chosen);
        expect(locations.length).toBeLessThanOrEqual(10);
        expect(locations.length > 0).toBe(chosen.length > 0);
      }),
    );
  });
});
