import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { slugFromName } from "../../src/utils/slug.util.js";
import { isPossibleOrganizationSlug } from "../../src/validators/organization.validator.js";

const RANDOM_SLUG = /^org-[0-9a-f]{8}$/;

describe("slugFromName", () => {
  it.each([
    ["a host name", "acme.example", "acme-example"],
    ["accents, composed or not", "Café Ne\u0301e", "cafe-nee"],
    ["runs of other characters, also at the ends", "  --Acme & Söhne (EU)! ", "acme-sohne-eu"],
    ["a letter without a plain form", "Straße 7", "stra-e-7"],
    ["80 characters", "a".repeat(80), "a".repeat(48)],
    ["a hyphen at the cut", `${"a".repeat(47)} b`, "a".repeat(47)],
    ["the shortest slug", "Abc", "abc"],
  ])("handles %s", (_case, name, slug) => {
    expect(slugFromName(name)).toBe(slug);
  });

  it.each([
    ["too short", "Ab"],
    ["without a usable character", "東京 😀"],
    ["reserved", "Pricing"],
    ["empty", ""],
  ])("makes up a slug for a name that is %s", (_case, name) => {
    expect(slugFromName(name)).toMatch(RANDOM_SLUG);
  });

  it("makes a slug an address can have from any name", () => {
    fc.assert(
      fc.property(fc.string({ unit: "binary", maxLength: 100 }), (name) => {
        const slug = slugFromName(name);

        expect(isPossibleOrganizationSlug(slug), slug).toBe(true);
      }),
    );
  });
});
