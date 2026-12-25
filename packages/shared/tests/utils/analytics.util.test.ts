import { describe, expect, it } from "vitest";
import { routes } from "../../src/constants/route.constant.js";
import { isAnalyticsFunnelPath } from "../../src/utils/analytics.util.js";

describe("isAnalyticsFunnelPath", () => {
  it("accepts the landing page", () => {
    expect(isAnalyticsFunnelPath(routes.home)).toBe(true);
  });

  it("accepts the pricing, connect and changelog pages and the pages under them", () => {
    for (const root of [routes.changelog, routes.connect, routes.pricing]) {
      expect(isAnalyticsFunnelPath(root)).toBe(true);
      expect(isAnalyticsFunnelPath(`${root}/initial-release`)).toBe(true);
    }
  });

  it("accepts the signup and onboarding pages", () => {
    expect(isAnalyticsFunnelPath(routes.signup)).toBe(true);
    expect(isAnalyticsFunnelPath(routes.onboarding)).toBe(true);
  });

  it("accepts a funnel root written with a trailing slash", () => {
    expect(isAnalyticsFunnelPath("/pricing/")).toBe(true);
  });

  it("rejects invite links", () => {
    expect(isAnalyticsFunnelPath(routes.invite("invite-token"))).toBe(false);
  });

  it("rejects the auth pages other than signup", () => {
    expect(isAnalyticsFunnelPath(routes.login)).toBe(false);
    expect(isAnalyticsFunnelPath(routes.loginLinkSent)).toBe(false);
  });

  it("rejects the legal pages", () => {
    expect(isAnalyticsFunnelPath(routes.privacy)).toBe(false);
    expect(isAnalyticsFunnelPath(routes.terms)).toBe(false);
  });

  it("rejects the logged-in product pages", () => {
    expect(isAnalyticsFunnelPath(routes.dashboard)).toBe(false);
    expect(isAnalyticsFunnelPath(routes.account)).toBe(false);
    expect(isAnalyticsFunnelPath(routes.organizationHome("huglead"))).toBe(false);
    expect(isAnalyticsFunnelPath(routes.organizationBilling("huglead"))).toBe(false);
  });

  it("rejects a path that only shares a funnel root's prefix", () => {
    expect(isAnalyticsFunnelPath("/pricingx")).toBe(false);
    expect(isAnalyticsFunnelPath("/changelogs")).toBe(false);
    expect(isAnalyticsFunnelPath("/signup-later")).toBe(false);
    expect(isAnalyticsFunnelPath("/onboardings/x")).toBe(false);
  });
});
