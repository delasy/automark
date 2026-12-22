import { routes } from "@automark/shared/constants";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { teamSwitchHref } from "../../src/lib/team-switch";

const slug = fc.stringMatching(/^[a-z0-9]+(?:-[a-z0-9]+){0,2}$/u);
const twoSlugs = fc.uniqueArray(slug, { maxLength: 2, minLength: 2 });
const segment = fc.webSegment().filter((value) => value.length > 0);
const trailingSlash = fc.constantFrom("", "/");

describe("teamSwitchHref", () => {
  it("keeps the same team page when switching from one of the active team's other pages", () => {
    fc.assert(
      fc.property(
        twoSlugs,
        segment,
        fc.array(segment, { maxLength: 3 }),
        trailingSlash,
        ([active = "", next = ""], first, rest, end) => {
          const segments = [first, ...rest];

          expect(teamSwitchHref(`/${active}/${segments.join("/")}${end}`, active, next)).toBe(
            routes.teamPath(next, segments),
          );
        },
      ),
    );
  });

  it("opens the picked team's home from a path outside the active team", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(slug, { maxLength: 3, minLength: 3 }),
        fc.array(segment, { maxLength: 3 }),
        ([active = "", next = "", elsewhere = ""], rest) => {
          expect(teamSwitchHref("/", active, next)).toBe(routes.teamHome(next));
          expect(teamSwitchHref(`/${[elsewhere, ...rest].join("/")}`, active, next)).toBe(
            routes.teamHome(next),
          );
        },
      ),
    );
  });
});
