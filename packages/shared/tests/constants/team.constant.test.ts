import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { posthogConfig } from "../../src/constants/analytics.constant.js";
import { routes } from "../../src/constants/route.constant.js";
import { isReservedTeamSlug, reservedTeamSlugs, team } from "../../src/constants/team.constant.js";

function firstSegment(path: string): string {
  return path.split(/[/?#]/u)[1] ?? "";
}

const pageSlug = fc.stringMatching(team.slug.PATTERN);

const staticRoutes = Object.values(routes).filter(
  (route): route is string => typeof route === "string" && route.startsWith("/"),
);

describe("reservedTeamSlugs", () => {
  it("reserves every top-level segment of a static route that a team slug could take", () => {
    for (const path of [...staticRoutes, posthogConfig.API_PATH]) {
      const segment = firstSegment(path);

      if (team.slug.PATTERN.test(segment)) {
        expect(isReservedTeamSlug(segment), path).toBe(true);
      }
    }
  });

  it("reserves the invite hub, whatever token it serves", () => {
    fc.assert(
      fc.property(pageSlug, (slug) => {
        const path = routes.invite(slug);

        expect(isReservedTeamSlug(firstSegment(path)), path).toBe(true);
      }),
    );
  });

  it("holds every entry in a shape a team slug could actually take", () => {
    for (const slug of reservedTeamSlugs) {
      expect(slug).toBe(slug.toLowerCase());
      expect(team.slug.PATTERN.test(slug)).toBe(true);
      expect(slug.length).toBeLessThanOrEqual(team.slug.MAX_LENGTH);
    }
  });

  it("leaves an ordinary team slug free", () => {
    expect(isReservedTeamSlug("automark")).toBe(false);
    expect(isReservedTeamSlug("learn-more")).toBe(false);
  });
});
