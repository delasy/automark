import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { posthogConfig } from "../../src/constants/analytics.constant.js";
import {
  isReservedOrganizationSlug,
  organization,
  reservedOrganizationSlugs,
} from "../../src/constants/organization.constant.js";
import { routes } from "../../src/constants/route.constant.js";

function firstSegment(path: string): string {
  return path.split(/[/?#]/u)[1] ?? "";
}

const pageSlug = fc.stringMatching(organization.slug.PATTERN);

const staticRoutes = Object.values(routes).filter(
  (route): route is string => typeof route === "string" && route.startsWith("/"),
);

describe("reservedOrganizationSlugs", () => {
  it("reserves every top-level segment of a static route that an organization slug could take", () => {
    for (const path of [...staticRoutes, posthogConfig.API_PATH]) {
      const segment = firstSegment(path);

      if (organization.slug.PATTERN.test(segment)) {
        expect(isReservedOrganizationSlug(segment), path).toBe(true);
      }
    }
  });

  it("reserves the invite hub, whatever token it serves", () => {
    fc.assert(
      fc.property(pageSlug, (slug) => {
        const path = routes.invite(slug);

        expect(isReservedOrganizationSlug(firstSegment(path)), path).toBe(true);
      }),
    );
  });

  it("holds every entry in a shape an organization slug could actually take", () => {
    for (const slug of reservedOrganizationSlugs) {
      expect(slug).toBe(slug.toLowerCase());
      expect(organization.slug.PATTERN.test(slug)).toBe(true);
      expect(slug.length).toBeLessThanOrEqual(organization.slug.MAX_LENGTH);
    }
  });

  it.each(["org", "organization", "organizations", "orgs", "project", "projects", "team", "teams"])(
    "reserves %s, a word for what a slug belongs to",
    (slug) => {
      expect(isReservedOrganizationSlug(slug)).toBe(true);
    },
  );

  it("leaves an ordinary organization slug free", () => {
    expect(isReservedOrganizationSlug("huglead")).toBe(false);
    expect(isReservedOrganizationSlug("learn-more")).toBe(false);
  });
});
