import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { industries, productLimits } from "../../src/constants/product.constant.js";
import {
  companySizes,
  companyTypes,
  targetLocations,
} from "../../src/constants/targeting.constant.js";
import {
  CompanySearchQuerySchema,
  UpdateProductBodySchema,
} from "../../src/validators/product.validator.js";

const RIVAL = { name: "Rival", domain: null, linkedinUrl: null, xHandle: null };

const choices = [
  { field: "targetIndustries", known: industries, limit: productLimits.targetIndustries.MAX_ITEMS },
  {
    field: "targetLocations",
    known: targetLocations,
    limit: productLimits.targetLocations.MAX_ITEMS,
  },
  { field: "targetCompanyTypes", known: companyTypes, limit: companyTypes.length },
  { field: "targetCompanySizes", known: companySizes, limit: companySizes.length },
];

function isAccepted(body: object): boolean {
  return UpdateProductBodySchema.safeParse(body).success;
}

describe("the targeting of a product", () => {
  it.each(choices)(
    "takes $field in any order, and keeps each once in list order",
    ({ field, known, limit }) => {
      const chosen = fc.subarray([...known], { maxLength: Math.floor(limit / 2) }).chain((list) =>
        fc.record({
          list: fc.constant(list),
          typed: fc.shuffledSubarray([...list, ...list], { minLength: list.length * 2 }),
        }),
      );

      fc.assert(
        fc.property(chosen, ({ list, typed }) => {
          expect(UpdateProductBodySchema.parse({ [field]: typed })).toEqual({ [field]: list });
        }),
      );
    },
  );

  it.each(choices)("refuses $field outside the list or its limit", ({ field, known, limit }) => {
    expect(isAccepted({ [field]: ["Atlantis"] })).toBe(false);
    expect(isAccepted({ [field]: Array(limit + 1).fill(known[0]) })).toBe(false);
  });

  it.each([
    ["8 words", "remind late payers of the invoice they forgot", true],
    ["9 words", "remind late payers of all the invoices they forgot", false],
    ["9 words joined by hyphens", "one-two-three four-five-six seven-eight-nine", false],
    ["a word with an apostrophe as one word", "clients don't ever pay what they’re billed", true],
    ["no letter or digit", "?!", false],
  ])("counts %s in a keyword", (_case, keyword, expected) => {
    expect(isAccepted({ keywords: ["invoices", keyword] })).toBe(expected);
  });

  it.each([
    ["targetTitles", 11, "Owner"],
    ["targetTitles", 1, "o".repeat(81)],
    ["keywords", 11, "invoices"],
    ["keywords", 1, "i".repeat(81)],
    ["competitors", 7, RIVAL],
  ])("refuses %s beyond its limit", (field, count, item) => {
    expect(isAccepted({ [field]: Array(count).fill(item) })).toBe(false);
  });
});

describe("the name in a company search", () => {
  it.each([
    ["  ACME\t\n Studio ", "acme studio"],
    ["a\u200Bc\u202Eme", "acme"],
    ["ÉTÉ", "été"],
    ["3 m & co", "3 m & co"],
    ["a".repeat(80), "a".repeat(80)],
  ])("is the same for every way to write %j", (query, searched) => {
    expect(CompanySearchQuerySchema.parse({ query })).toEqual({ query: searched });
  });

  it.each(["", "ac", " a c ", "a--------c", "a\u200B\u200Bc", "a".repeat(81)])(
    "is refused as too short or too long: %j",
    (query) => {
      expect(CompanySearchQuerySchema.safeParse({ query }).success).toBe(false);
    },
  );
});

describe("the competitors of a product", () => {
  it("keeps clean names and addresses", () => {
    const competitors = [
      {
        name: " Rival\u202E ",
        domain: " WWW.Rival.example ",
        linkedinUrl: "https://uk.linkedin.com/company/Rival/about/",
        xHandle: "https://x.com/rival",
      },
      RIVAL,
      RIVAL,
    ];

    expect(UpdateProductBodySchema.parse({ competitors })).toEqual({
      competitors: [
        {
          name: "Rival",
          domain: "rival.example",
          linkedinUrl: "https://linkedin.com/company/rival",
          xHandle: "rival",
        },
        RIVAL,
        RIVAL,
      ],
    });
  });

  it.each([
    ["a name without visible text", [{ ...RIVAL, name: "\u202E" }]],
    ["an address inside a network", [{ ...RIVAL, domain: "crm.internal" }]],
    ["a personal LinkedIn page", [{ ...RIVAL, linkedinUrl: "linkedin.com/in/robin" }]],
    ["a page of X itself", [{ ...RIVAL, xHandle: "home" }]],
    [
      "one website twice",
      [
        { ...RIVAL, domain: "rival.example" },
        { ...RIVAL, name: "Twin", domain: "www.rival.example" },
      ],
    ],
    [
      "one LinkedIn page twice",
      [
        { ...RIVAL, linkedinUrl: "linkedin.com/company/rival" },
        { ...RIVAL, name: "Twin", linkedinUrl: "linkedin.com/company/Rival/" },
      ],
    ],
  ])("refuses %s", (_case, competitors) => {
    expect(isAccepted({ competitors })).toBe(false);
  });
});
