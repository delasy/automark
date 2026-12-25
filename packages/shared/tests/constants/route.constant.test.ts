import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { routes } from "../../src/constants/route.constant.js";

const ORIGIN = "https://huglead.test";

const slug = fc.stringMatching(/^[a-z0-9][a-z0-9-]{0,30}$/);
const anyId = fc.string({ minLength: 1 });

const staticRoutePaths = Object.values(routes).filter(
  (value): value is string => typeof value === "string",
);

function isRootRelative(path: string): boolean {
  return path.startsWith("/") && !path.startsWith("//");
}

describe("routes", () => {
  it("keeps every static route root-relative and unique", () => {
    for (const path of staticRoutePaths) {
      expect(isRootRelative(path), path).toBe(true);
    }

    expect(new Set(staticRoutePaths).size).toBe(staticRoutePaths.length);
  });

  it("serves an organization's pages under its root, with billing and members in settings", () => {
    fc.assert(
      fc.property(slug, (organization) => {
        const root = routes.organizationHome(organization);
        const settings = routes.organizationSettings(organization);

        expect(root).toBe(`/${organization}`);
        expect(settings.startsWith(`${root}/`)).toBe(true);

        for (const path of [
          routes.organizationBilling(organization),
          routes.organizationMembers(organization),
        ]) {
          expect(path.startsWith(`${settings}/`), path).toBe(true);
        }
      }),
    );
  });

  it("builds the same organization path from segments as the dedicated organization builders", () => {
    fc.assert(
      fc.property(slug, (organization) => {
        expect(routes.organizationPath(organization, [])).toBe(
          routes.organizationHome(organization),
        );
        expect(routes.organizationPath(organization, ["settings"])).toBe(
          routes.organizationSettings(organization),
        );
        expect(routes.organizationPath(organization, ["settings", "billing"])).toBe(
          routes.organizationBilling(organization),
        );
        expect(routes.organizationPath(organization, ["settings", "members"])).toBe(
          routes.organizationMembers(organization),
        );
      }),
    );
  });

  it("resumes onboarding for an organization whose id the query string reads back unchanged", () => {
    fc.assert(
      fc.property(anyId, (organizationId) => {
        const url = new URL(routes.onboardingOrganization(organizationId), ORIGIN);

        expect(url.pathname).toBe(routes.onboarding);
        expect(url.searchParams.get("organization")).toBe(organizationId);
      }),
    );
  });
});
