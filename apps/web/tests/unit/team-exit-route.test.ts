import { routes } from "@automark/shared/constants";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { teamExitRoute } from "../../src/lib/team-exit-route";

const teamId = fc.uuid();

const otherTeamIds = (leftId: string) =>
  fc.uniqueArray(
    fc.uuid().filter((id) => id !== leftId),
    { maxLength: 4, minLength: 1 },
  );

describe("teamExitRoute", () => {
  it("sends a member whose cached teams hold only the team they left to new-team onboarding", () => {
    fc.assert(
      fc.property(teamId, fc.nat({ max: 3 }), (leftId, copies) => {
        const cached = Array.from({ length: copies }, () => ({ id: leftId }));

        expect(teamExitRoute(cached, leftId)).toBe(routes.onboardingNewTeam);
      }),
    );
  });

  it("sends a member who still belongs to another team to the dashboard", () => {
    fc.assert(
      fc.property(
        teamId.chain((leftId) =>
          fc.tuple(fc.constant(leftId), otherTeamIds(leftId), fc.boolean(), fc.nat()),
        ),
        ([leftId, others, keepsLeft, slot]) => {
          const cached = others.map((id) => ({ id }));

          if (keepsLeft) {
            cached.splice(slot % (cached.length + 1), 0, { id: leftId });
          }

          expect(teamExitRoute(cached, leftId)).toBe(routes.dashboard);
        },
      ),
    );
  });

  it("falls back to the dashboard when no teams are cached", () => {
    fc.assert(
      fc.property(teamId, (leftId) => {
        expect(teamExitRoute(undefined, leftId)).toBe(routes.dashboard);
      }),
    );
  });
});
