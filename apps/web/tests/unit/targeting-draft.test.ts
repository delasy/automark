import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  draftedTargeting,
  EMPTY_TARGETING_DRAFT,
  storedTargeting,
  targetingChanges,
  withoutSaved,
  type TargetingDraft,
} from "../../src/lib/targeting-draft";
import { productFixture } from "../support/product-fixture";

const PRODUCT = productFixture({
  exclusions: ["Students"],
  targetCompanySizes: ["1-10"],
  targetCompanyTypes: ["Startup"],
  targetIndustries: ["Design"],
  targetLocations: ["Ireland"],
  targetTitles: ["Owner"],
});
const STORED = storedTargeting(PRODUCT);

describe("storedTargeting", () => {
  it("is empty without a product", () => {
    expect(storedTargeting(null)).toEqual({
      exclusions: [],
      targetCompanySizes: [],
      targetCompanyTypes: [],
      targetIndustries: [],
      targetLocations: [],
      targetTitles: [],
    });
  });

  it("leaves out choices that no longer exist, so that saving cannot fail on them", () => {
    const stored = storedTargeting({
      ...PRODUCT,
      targetCompanySizes: ["1-10", "3-4"],
      targetIndustries: ["Design", "Alchemy"],
      targetLocations: ["Atlantis"],
    });

    expect(stored).toMatchObject({
      targetCompanySizes: ["1-10"],
      targetIndustries: ["Design"],
      targetLocations: [],
    });
  });
});

describe("draftedTargeting", () => {
  it("shows what was changed over what is stored, also when it was emptied", () => {
    const draft: TargetingDraft = { typed: {}, values: { exclusions: [], targetTitles: ["Chef"] } };

    expect(draftedTargeting(STORED, EMPTY_TARGETING_DRAFT)).toEqual(STORED);
    expect(draftedTargeting(STORED, draft)).toEqual({
      ...STORED,
      exclusions: [],
      targetTitles: ["Chef"],
    });
  });
});

describe("targetingChanges", () => {
  it("has nothing to save when nothing changed, or when it was changed back", () => {
    const changedBack: TargetingDraft = {
      typed: { exclusions: " , ", targetTitles: "owner" },
      values: { targetTitles: ["Owner"] },
    };

    expect(targetingChanges(STORED, EMPTY_TARGETING_DRAFT, ["targetTitles"])).toBeNull();
    expect(targetingChanges(STORED, changedBack, ["targetTitles", "exclusions"])).toBeNull();
  });

  it("saves only what changed among the asked fields", () => {
    const draft: TargetingDraft = {
      typed: {},
      values: {
        exclusions: [],
        targetIndustries: ["Legal"],
        targetLocations: ["Ireland"],
        targetTitles: ["Chef"],
      },
    };

    expect(targetingChanges(STORED, draft, ["targetIndustries", "targetLocations"])).toEqual({
      targetIndustries: ["Legal"],
    });
    expect(targetingChanges(STORED, draft, ["exclusions"])).toEqual({ exclusions: [] });
  });

  it("takes along what was typed but not added yet", () => {
    const draft: TargetingDraft = {
      typed: { exclusions: "Acme, Inc., Agencies", targetTitles: "Chef" },
      values: { targetTitles: ["Owner", "Baker"] },
    };

    expect(targetingChanges(STORED, draft, ["targetTitles"])).toEqual({
      targetTitles: ["Owner", "Baker", "Chef"],
    });
    expect(targetingChanges(STORED, draft, ["exclusions"])).toEqual({
      exclusions: ["Students", "Acme, Inc.", "Agencies"],
    });
  });
});

describe("withoutSaved", () => {
  const saved: TargetingDraft = {
    typed: { targetTitles: "Chef" },
    values: { exclusions: ["Agencies"], targetTitles: ["Owner", "Baker"] },
  };

  it("forgets the saved fields and keeps the others", () => {
    const left = withoutSaved(saved, saved, ["targetTitles", "targetIndustries"]);

    expect(left).toEqual({
      typed: {},
      values: { exclusions: ["Agencies"] },
    });
  });

  it("keeps whatever was changed or typed while the save was running", () => {
    fc.assert(
      fc.property(fc.array(fc.string(), { maxLength: 4 }), fc.string(), (titles, text) => {
        const draft: TargetingDraft = {
          typed: { targetTitles: `${text}!` },
          values: { ...saved.values, targetTitles: titles },
        };
        const left = withoutSaved(draft, saved, ["targetTitles"]);

        expect(left.values.targetTitles).toEqual(titles);
        expect(left.typed.targetTitles).toBe(`${text}!`);
      }),
    );
  });
});
