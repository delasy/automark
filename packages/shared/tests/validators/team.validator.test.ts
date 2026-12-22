import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { reservedTeamSlugs, team } from "../../src/constants/team.constant.js";
import {
  isPossibleTeamSlug,
  slugifyTeamName,
  teamNameSchema,
  teamSlugSchema,
} from "../../src/validators/team.validator.js";

const SLUG_LETTERS = "abcdefghijklmnopqrstuvwxyz0123456789";

function isKebabCase(value: string): boolean {
  return value
    .split("-")
    .every(
      (segment) =>
        segment.length > 0 && [...segment].every((character) => SLUG_LETTERS.includes(character)),
    );
}

const teamName = fc.oneof(
  fc.string({
    unit: fc.oneof(
      { weight: 4, arbitrary: fc.string({ unit: "grapheme-ascii", minLength: 1, maxLength: 1 }) },
      { weight: 2, arbitrary: fc.constantFrom(" ", "-", "_", "\t", "--", " - ", "A", "Z") },
      { weight: 1, arbitrary: fc.string({ unit: "grapheme", minLength: 1, maxLength: 1 }) },
    ),
    maxLength: 70,
  }),
  fc.string({
    unit: fc.constantFrom("a", "B", "7", " ", "-", "&"),
    minLength: team.slug.MAX_LENGTH - 4,
    maxLength: team.slug.MAX_LENGTH + 8,
  }),
);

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

describe("slugifyTeamName", () => {
  it("turns any name into kebab-case within the cap, which the slug schema accepts once long enough", () => {
    fc.assert(
      fc.property(teamName, (name) => {
        const slug = slugifyTeamName(name);

        expect(slug.length).toBeLessThanOrEqual(team.slug.MAX_LENGTH);
        expect(slug === "" || isKebabCase(slug)).toBe(true);
        expect(teamSlugSchema.safeParse(slug).success).toBe(slug.length >= team.slug.MIN_LENGTH);
      }),
    );
  });

  it("is idempotent, so re-slugifying a suggested slug never changes it", () => {
    fc.assert(
      fc.property(teamName, (name) => {
        const slug = slugifyTeamName(name);

        expect(slugifyTeamName(slug)).toBe(slug);
      }),
    );
  });

  it("leaves a name that is already a valid team slug unchanged", () => {
    fc.assert(
      fc.property(validTeamSlug, (slug) => {
        expect(slugifyTeamName(slug)).toBe(slug);
      }),
    );
  });
});
