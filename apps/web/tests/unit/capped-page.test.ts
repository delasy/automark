import { routes } from "@huglead/shared/constants";
import { describe, expect, it } from "vitest";
import { isCappedPage } from "../../src/lib/capped-page";

const ORGANIZATION_SLUG = "nova-labs";

describe("isCappedPage", () => {
  it.each([
    routes.account,
    routes.organizationConnect(ORGANIZATION_SLUG),
    routes.organizationSettings(ORGANIZATION_SLUG),
    routes.organizationMembers(ORGANIZATION_SLUG),
    routes.organizationBilling(ORGANIZATION_SLUG),
  ])("caps %s", (pathname) => {
    expect(isCappedPage(pathname)).toBe(true);
  });

  it.each([
    routes.organizationHome(ORGANIZATION_SLUG),
    routes.organizationHome("settings"),
    routes.home,
  ])("keeps %s at the full width", (pathname) => {
    expect(isCappedPage(pathname)).toBe(false);
  });
});
