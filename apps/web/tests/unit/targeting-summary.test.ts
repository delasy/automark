import { describe, expect, it } from "vitest";
import {
  storedTargeting,
  targetingFields,
  type TargetingField,
} from "../../src/lib/targeting-draft";
import { targetingSummary } from "../../src/lib/targeting-summary";
import { productFixture } from "../support/product-fixture";

const TARGETING = storedTargeting(
  productFixture({
    competitors: [
      { domain: null, linkedinUrl: null, name: "Acme, Inc.", xHandle: null },
      { domain: "globex.example", linkedinUrl: null, name: "Globex", xHandle: null },
    ],
    exclusions: ["Students"],
    keywords: ["cafe logo"],
    targetCompanySizes: ["1-10", "11-50"],
    targetCompanyTypes: ["Startup"],
    targetIndustries: ["Design"],
    targetLocations: ["Ireland"],
    targetTitles: ["Owner", "Chef"],
    trackedEvents: ["hiring_surge", "funding"],
  }),
);

describe("targetingSummary", () => {
  it.each<[TargetingField, string]>([
    ["targetTitles", "Owner \u00b7 Chef"],
    ["targetIndustries", "Design"],
    ["targetLocations", "Ireland"],
    ["targetCompanyTypes", "Startup"],
    ["targetCompanySizes", "1\u201310 \u00b7 11\u201350"],
    ["exclusions", "Students"],
    ["trackedEvents", "Funding \u00b7 Several openings"],
    ["keywords", "cafe logo"],
    ["competitors", "Acme, Inc. \u00b7 Globex"],
  ])("lists the choices of %s", (field, summary) => {
    expect(targetingSummary(TARGETING, field)).toBe(summary);
  });

  it("tells an open filter apart from an empty list", () => {
    const nothing = storedTargeting(null);
    const summaries = targetingFields.map((field) => targetingSummary(nothing, field));

    expect(summaries).toEqual(["All", "All", "All", "All", "All", "None", "None", "None", "None"]);
  });
});
