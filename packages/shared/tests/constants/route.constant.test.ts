import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { onboardingSteps, routes } from "../../src/constants/route.constant.js";

const ORIGIN = "https://automark.test";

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

  it("serves a team's pages under its root, with billing and members in settings", () => {
    fc.assert(
      fc.property(slug, (team) => {
        const root = routes.teamHome(team);
        const settings = routes.teamSettings(team);

        expect(root).toBe(`/${team}`);
        expect(settings.startsWith(`${root}/`)).toBe(true);

        for (const path of [routes.teamBilling(team), routes.teamMembers(team)]) {
          expect(path.startsWith(`${settings}/`), path).toBe(true);
        }
      }),
    );
  });

  it("builds the same team path from segments as the dedicated team builders", () => {
    fc.assert(
      fc.property(slug, (team) => {
        expect(routes.teamPath(team, [])).toBe(routes.teamHome(team));
        expect(routes.teamPath(team, ["settings"])).toBe(routes.teamSettings(team));
        expect(routes.teamPath(team, ["settings", "billing"])).toBe(routes.teamBilling(team));
        expect(routes.teamPath(team, ["settings", "members"])).toBe(routes.teamMembers(team));
      }),
    );
  });

  it("resumes onboarding for a team whose id the query string reads back unchanged", () => {
    fc.assert(
      fc.property(
        anyId,
        fc.option(fc.constantFrom(...onboardingSteps), { nil: undefined }),
        (teamId, step) => {
          const url = new URL(routes.onboardingTeam(teamId, step), ORIGIN);

          expect(url.pathname).toBe(routes.onboarding);
          expect(url.searchParams.get("team")).toBe(teamId);
          expect(url.searchParams.get("step")).toBe(step ?? null);
        },
      ),
    );
  });
});
