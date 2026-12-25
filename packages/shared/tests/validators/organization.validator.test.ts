import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  organization,
  reservedOrganizationSlugs,
} from "../../src/constants/organization.constant.js";
import {
  isPossibleOrganizationSlug,
  organizationNameSchema,
} from "../../src/validators/organization.validator.js";

const SLUG_LETTERS = "abcdefghijklmnopqrstuvwxyz0123456789";

function isKebabCase(value: string): boolean {
  return value
    .split("-")
    .every(
      (segment) =>
        segment.length > 0 && [...segment].every((character) => SLUG_LETTERS.includes(character)),
    );
}

const slugSegment = fc.string({
  unit: fc.constantFrom(...SLUG_LETTERS),
  minLength: 1,
  maxLength: 10,
});

const validOrganizationSlug = fc
  .array(slugSegment, { minLength: 1, maxLength: 8 })
  .map((segments) => segments.join("-"))
  .filter(
    (slug) =>
      slug.length >= organization.slug.MIN_LENGTH && slug.length <= organization.slug.MAX_LENGTH,
  );

const slugCandidate = fc.oneof(
  validOrganizationSlug,
  fc.constantFrom(...reservedOrganizationSlugs),
  fc.string({ unit: fc.constantFrom("a", "z", "0", "9", "-", "_"), maxLength: 12 }),
  fc
    .integer({ min: organization.slug.MAX_LENGTH - 1, max: organization.slug.MAX_LENGTH + 1 })
    .chain((length) =>
      fc.string({ unit: fc.constantFrom("a", "b"), minLength: length, maxLength: length }),
    ),
);

describe("organizationNameSchema", () => {
  it("rejects an organization name containing a link", () => {
    const result = organizationNameSchema.safeParse("Join us at www.evil.com");

    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.message)).toContain("Cannot contain links");
  });

  it("rejects an organization name containing angle brackets", () => {
    const result = organizationNameSchema.safeParse("Organization <Rocket>");

    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.message)).toContain(
      "Cannot contain < or > characters",
    );
  });
});

describe("isPossibleOrganizationSlug", () => {
  it("accepts exactly the unreserved kebab-case slugs between the length bounds", () => {
    fc.assert(
      fc.property(slugCandidate, (slug) => {
        expect(isPossibleOrganizationSlug(slug)).toBe(
          slug.length >= organization.slug.MIN_LENGTH &&
            slug.length <= organization.slug.MAX_LENGTH &&
            isKebabCase(slug) &&
            !reservedOrganizationSlugs.has(slug),
        );
      }),
    );
  });
});
