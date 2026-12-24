import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { reservedTeamSlugs, team } from "../../src/constants/team.constant.js";
import { isPossibleTeamSlug, teamNameSchema } from "../../src/validators/team.validator.js";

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

const validTeamSlug = fc
  .array(slugSegment, { minLength: 1, maxLength: 8 })
  .map((segments) => segments.join("-"))
  .filter((slug) => slug.length >= team.slug.MIN_LENGTH && slug.length <= team.slug.MAX_LENGTH);

const slugCandidate = fc.oneof(
  validTeamSlug,
  fc.constantFrom(...reservedTeamSlugs),
  fc.string({ unit: fc.constantFrom("a", "z", "0", "9", "-", "_"), maxLength: 12 }),
  fc
    .integer({ min: team.slug.MAX_LENGTH - 1, max: team.slug.MAX_LENGTH + 1 })
    .chain((length) =>
      fc.string({ unit: fc.constantFrom("a", "b"), minLength: length, maxLength: length }),
    ),
);

describe("teamNameSchema", () => {
  it("rejects a team name containing a link", () => {
    const result = teamNameSchema.safeParse("Join us at www.evil.com");

    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.message)).toContain("Cannot contain links");
  });

  it("rejects a team name containing angle brackets", () => {
    const result = teamNameSchema.safeParse("Team <Rocket>");

    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.message)).toContain(
      "Cannot contain < or > characters",
    );
  });
});

describe("isPossibleTeamSlug", () => {
  it("accepts exactly the unreserved kebab-case slugs between the length bounds", () => {
    fc.assert(
      fc.property(slugCandidate, (slug) => {
        expect(isPossibleTeamSlug(slug)).toBe(
          slug.length >= team.slug.MIN_LENGTH &&
            slug.length <= team.slug.MAX_LENGTH &&
            isKebabCase(slug) &&
            !reservedTeamSlugs.has(slug),
        );
      }),
    );
  });
});
