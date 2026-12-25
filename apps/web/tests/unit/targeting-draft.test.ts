import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  draftedTargeting,
  EMPTY_TARGETING_DRAFT,
  hasTypedText,
  storedTargeting,
  targetingChanges,
  targetingFields,
  typedProblem,
  withChanges,
  withoutFields,
  withoutSaved,
  withoutSuggestion,
  withoutUnchanged,
  withSuggestion,
  type TargetingDraft,
} from "../../src/lib/targeting-draft";
import { productFixture } from "../support/product-fixture";

const GLOBEX = {
  domain: "globex.example",
  linkedinUrl: null,
  name: "Globex",
  xHandle: null,
};
const PRODUCT = productFixture({
  competitors: [GLOBEX],
  exclusions: ["Students"],
  keywords: ["new logo"],
  targetCompanySizes: ["1-10"],
  targetCompanyTypes: ["Startup"],
  targetIndustries: ["Design"],
  targetLocations: ["Ireland"],
  targetTitles: ["Owner"],
  trackedEvents: ["funding"],
  website: "https://fernstudio.example",
});
const STORED = storedTargeting(PRODUCT);

describe("storedTargeting", () => {
  it("is empty without a product", () => {
    expect(storedTargeting(null)).toEqual({
      competitors: [],
      exclusions: [],
      keywords: [],
      targetCompanySizes: [],
      targetCompanyTypes: [],
      targetIndustries: [],
      targetLocations: [],
      targetTitles: [],
      trackedEvents: [],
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

    expect(targetingChanges(PRODUCT, EMPTY_TARGETING_DRAFT, ["targetTitles"])).toBeNull();
    expect(targetingChanges(PRODUCT, changedBack, ["targetTitles", "exclusions"])).toBeNull();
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

    expect(targetingChanges(PRODUCT, draft, ["targetIndustries", "targetLocations"])).toEqual({
      targetIndustries: ["Legal"],
    });
    expect(targetingChanges(PRODUCT, draft, ["exclusions"])).toEqual({ exclusions: [] });
  });

  it("takes along what was typed but not added yet", () => {
    const draft: TargetingDraft = {
      typed: { exclusions: "Acme, Inc., Agencies", targetTitles: "Chef" },
      values: { targetTitles: ["Owner", "Baker"] },
    };

    expect(targetingChanges(PRODUCT, draft, ["targetTitles"])).toEqual({
      targetTitles: ["Owner", "Baker", "Chef"],
    });
    expect(targetingChanges(PRODUCT, draft, ["exclusions"])).toEqual({
      exclusions: ["Students", "Acme, Inc.", "Agencies"],
    });
  });
});

describe("targetingChanges of the signals, keywords and competitors", () => {
  it("saves a field that is always saved, also when nothing was changed", () => {
    expect(
      targetingChanges(PRODUCT, EMPTY_TARGETING_DRAFT, ["trackedEvents"], ["trackedEvents"]),
    ).toEqual({ trackedEvents: ["funding"] });
    expect(targetingChanges(PRODUCT, EMPTY_TARGETING_DRAFT, ["trackedEvents"])).toBeNull();
  });

  it("takes along a typed keyword and a typed competitor", () => {
    const draft: TargetingDraft = {
      typed: { competitors: "Initech, Inc.", keywords: "logo for a cafe" },
      values: {},
    };

    expect(targetingChanges(PRODUCT, draft, ["competitors", "keywords"])).toEqual({
      competitors: [
        GLOBEX,
        { domain: null, linkedinUrl: null, name: "Initech, Inc.", xHandle: null },
      ],
      keywords: ["new logo", "logo for a cafe"],
    });
  });
});

describe("typedProblem", () => {
  const TEN = Array.from({ length: 10 }, (_, index) => `keyword ${String(index)}`);
  const FULL = "10 is the most you can add. Remove one to add another.";

  it.each([
    ["globex.example", 'You already have "Globex".'],
    ["fernstudio.example", "That's your own company."],
    ["someone@globex.example", expect.stringContaining("the company's own website")],
  ])("names why the typed competitor %s cannot be added", (competitors, text) => {
    const draft: TargetingDraft = { typed: { competitors }, values: {} };

    expect(typedProblem(PRODUCT, draft, ["keywords", "competitors"])).toEqual({
      field: "competitors",
      text,
    });
  });

  it.each(["", "  ", "Initech"])('lets the typed competitor "%s" through', (competitors) => {
    const draft: TargetingDraft = { typed: { competitors }, values: {} };

    expect(typedProblem(PRODUCT, draft, ["competitors"])).toBeNull();
  });

  it("names the first field with text that cannot be added, of the fields to save", () => {
    const draft: TargetingDraft = {
      typed: { competitors: "globex.example", keywords: "logo", targetTitles: "Chef" },
      values: { keywords: TEN },
    };

    expect(typedProblem(PRODUCT, draft, targetingFields)).toEqual({
      field: "keywords",
      text: FULL,
    });
    expect(typedProblem(PRODUCT, draft, ["targetTitles", "trackedEvents"])).toBeNull();
    expect(typedProblem(null, { typed: { keywords: "?!" }, values: {} }, ["keywords"])).toEqual({
      field: "keywords",
      text: "Use letters or numbers.",
    });
  });

  it("lets a typed value through that is already in the list", () => {
    const draft: TargetingDraft = { typed: { keywords: "Keyword 3" }, values: { keywords: TEN } };

    expect(typedProblem(PRODUCT, draft, ["keywords"])).toBeNull();
    expect(targetingChanges(PRODUCT, draft, ["keywords"])).toEqual({ keywords: TEN });
  });
});

describe("hasTypedText", () => {
  it("counts text that was not added yet, in the asked fields only", () => {
    const draft: TargetingDraft = { typed: { keywords: "cafe", targetTitles: " " }, values: {} };

    expect(hasTypedText(draft, ["trackedEvents", "keywords"])).toBe(true);
    expect(hasTypedText(draft, ["targetTitles", "exclusions", "targetIndustries"])).toBe(false);
  });
});

describe("a suggestion in the draft", () => {
  const held: TargetingDraft = {
    typed: { exclusions: "Stud" },
    values: { exclusions: ["Agencies"], targetTitles: ["Owner"] },
  };
  const suggested = withSuggestion(held, { targetIndustries: ["Design"], targetTitles: ["Chef"] });

  it("replaces the targets, and gives back what they replaced", () => {
    expect(suggested.values).toMatchObject({
      exclusions: ["Agencies"],
      targetIndustries: ["Design"],
      targetTitles: ["Chef"],
    });
    expect(withoutSuggestion(suggested)).toEqual(held);
  });

  it("keeps other changes when it is taken back", () => {
    const changed = withChanges(suggested, { exclusions: [], targetTitles: ["Chef", "Baker"] });

    expect(withoutSuggestion(changed)).toEqual({
      typed: held.typed,
      values: { exclusions: [], targetTitles: ["Owner"] },
    });
  });

  it("is forgotten once it was saved, or once nothing of it is left", () => {
    const saved = withoutSaved(suggested, suggested, ["targetIndustries", "targetTitles"]);
    const emptied = withChanges(suggested, { targetIndustries: [], targetTitles: [] });

    expect(saved.replaced).toBeUndefined();
    expect(emptied.replaced).toBeUndefined();
    expect(withChanges(emptied, { targetTitles: ["Lawyer"] }).replaced).toBeUndefined();
  });
});

describe("withoutUnchanged", () => {
  it("lets go of what equals the stored choice, so that a later one shows", () => {
    const draft: TargetingDraft = {
      typed: { keywords: "cafe" },
      values: { exclusions: ["Agencies"], targetTitles: ["Owner"] },
    };

    expect(withoutUnchanged(draft, STORED)).toEqual({
      typed: { keywords: "cafe" },
      values: { exclusions: ["Agencies"] },
    });
  });

  it("returns the same draft when every change is one", () => {
    const draft: TargetingDraft = { typed: {}, values: { targetTitles: [] } };

    expect(withoutUnchanged(draft, STORED)).toBe(draft);
  });
});

describe("withoutFields", () => {
  it("forgets everything about the given fields and nothing else", () => {
    const draft: TargetingDraft = {
      typed: { keywords: "cafe", targetTitles: "Chef" },
      values: { exclusions: ["Agencies"], keywords: ["bakery"] },
    };

    expect(withoutFields(draft, ["keywords"])).toEqual({
      typed: { targetTitles: "Chef" },
      values: { exclusions: ["Agencies"] },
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
