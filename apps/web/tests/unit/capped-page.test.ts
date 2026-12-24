import { routes } from "@huglead/shared/constants";
import { describe, expect, it } from "vitest";
import { isCappedPage } from "../../src/lib/capped-page";

const TEAM_SLUG = "nova-labs";

describe("isCappedPage", () => {
  it.each([
    routes.account,
    routes.teamConnect(TEAM_SLUG),
    routes.teamSettings(TEAM_SLUG),
    routes.teamMembers(TEAM_SLUG),
    routes.teamBilling(TEAM_SLUG),
  ])("caps %s", (pathname) => {
    expect(isCappedPage(pathname)).toBe(true);
  });

  it.each([routes.teamHome(TEAM_SLUG), routes.teamHome("settings"), routes.home])(
    "keeps %s at the full width",
    (pathname) => {
      expect(isCappedPage(pathname)).toBe(false);
    },
  );
});
