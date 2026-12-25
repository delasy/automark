import { describe, expect, it } from "vitest";
import { isProfileWritten, toTargetingSuggestion } from "../../src/lib/targeting-suggestion";

const NOTHING = {
  targetCompanySizes: [],
  targetCompanyTypes: [],
  targetIndustries: [],
  targetLocations: [],
  targetTitles: [],
};

describe("toTargetingSuggestion", () => {
  it("takes over the choices that the fields can show", () => {
    const draft = {
      ...NOTHING,
      targetIndustries: ["Healthcare", "Alchemy"],
      targetLocations: ["Atlantis"],
      targetTitles: ["Practice owner"],
    };

    expect(toTargetingSuggestion({ draft, status: "written" })).toEqual({
      status: "written",
      targets: { ...NOTHING, targetIndustries: ["Healthcare"], targetTitles: ["Practice owner"] },
    });
  });

  it("is a refusal when nothing usable was suggested", () => {
    const draft = { ...NOTHING, targetLocations: ["Atlantis"] };

    expect(toTargetingSuggestion({ draft, status: "written" })).toEqual({
      reason: "not_understood",
      status: "refused",
    });
  });

  it("passes a refusal on", () => {
    const refused = { reason: "limit_reached", status: "refused" } as const;

    expect(toTargetingSuggestion(refused)).toEqual(refused);
  });
});

describe("isProfileWritten", () => {
  it.each([
    ["a description", { description: "Logos", offer: "" }, true],
    ["only an offer, as after the old onboarding", { description: null, offer: "Logos" }, true],
    ["neither", { description: null, offer: "" }, false],
  ])("knows a product with %s", (_case, product, isWritten) => {
    expect(isProfileWritten(product)).toBe(isWritten);
  });
});
