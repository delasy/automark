import { describe, expect, it } from "vitest";
import {
  analyticsCtaLocations,
  analyticsCtas,
  analyticsEvents,
  paddleCheckoutAnalyticsEvents,
  serverAnalyticsEvents,
} from "../../src/constants/analytics.constant.js";

const SNAKE_CASE = /^[a-z]+(?:_[a-z]+)*$/u;

function expectSnakeCaseAndUnique(names: readonly string[]): void {
  for (const name of names) {
    expect(name).toMatch(SNAKE_CASE);
  }

  expect(new Set(names).size).toBe(names.length);
}

describe("analytics vocabularies", () => {
  it("keeps every browser event, server event, CTA and CTA location snake_case and unique", () => {
    expectSnakeCaseAndUnique(Object.values(analyticsEvents));
    expectSnakeCaseAndUnique(Object.values(serverAnalyticsEvents));
    expectSnakeCaseAndUnique(analyticsCtas);
    expectSnakeCaseAndUnique(analyticsCtaLocations);
  });

  it("shares no name between a server and a browser event, so the web can never send a server milestone", () => {
    const browserNames = new Set<string>(Object.values(analyticsEvents));

    for (const name of Object.values(serverAnalyticsEvents)) {
      expect(browserNames.has(name)).toBe(false);
    }
  });
});

describe("paddleCheckoutAnalyticsEvents", () => {
  it("maps only Paddle checkout events, and reaches every checkout event", () => {
    const checkoutEvents = Object.values(analyticsEvents).filter((name) =>
      name.startsWith("checkout_"),
    );

    for (const paddleEvent of paddleCheckoutAnalyticsEvents.keys()) {
      expect(paddleEvent).toMatch(/^checkout\./u);
    }

    expect(new Set(paddleCheckoutAnalyticsEvents.values())).toEqual(new Set(checkoutEvents));
  });
});
