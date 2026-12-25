import { routes } from "@huglead/shared/constants";
import { describe, expect, it } from "vitest";
import { inAppConnectRoute, landingRoute } from "../../src/lib/landing-route";

const live = { accessState: "normal", onboardingRequired: false, slug: "acme" } as const;
const unpaid = { ...live, accessState: "restricted", onboardingRequired: true } as const;
const ended = { ...live, accessState: "restricted" } as const;

describe("landingRoute", () => {
  it("sends a person with no organization or an unpaid one to checkout, whatever they came for", () => {
    expect(landingRoute(null, routes.account)).toBe(routes.onboarding);
    expect(landingRoute(unpaid, routes.account)).toBe(routes.onboarding);
  });

  it("sends an ended or paused subscription to its billing page", () => {
    expect(landingRoute(ended, routes.account)).toBe(routes.organizationBilling("acme"));
  });

  it("sends a live subscription to the return path, or to connect without one", () => {
    expect(landingRoute(live, routes.account)).toBe(routes.account);
    expect(landingRoute(live)).toBe(routes.organizationConnect("acme"));
    expect(landingRoute(live, null)).toBe(routes.organizationConnect("acme"));
  });
});

describe("inAppConnectRoute", () => {
  it("leaves a person with no organization or an unpaid one on the public page", () => {
    expect(inAppConnectRoute(null)).toBeNull();
    expect(inAppConnectRoute(unpaid)).toBeNull();
  });

  it("opens the app for a live or an ended subscription", () => {
    expect(inAppConnectRoute(live)).toBe(routes.organizationConnect("acme"));
    expect(inAppConnectRoute(ended)).toBe(routes.organizationConnect("acme"));
  });
});
