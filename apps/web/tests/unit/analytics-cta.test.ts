// @vitest-environment happy-dom
import { analyticsCtaLocations, analyticsCtas, planKeys } from "@automark/shared/constants";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  ANALYTICS_CTA_SELECTOR,
  analyticsCtaAttributes,
  readAnalyticsCta,
  type CtaClickedProperties,
} from "../../src/lib/analytics-cta";

const ctaProperties = fc.record(
  {
    cta: fc.constantFrom(...analyticsCtas),
    location: fc.constantFrom(...analyticsCtaLocations),
    plan: fc.constantFrom(...planKeys),
  },
  { requiredKeys: ["cta", "location"] },
);

function elementWith(attributes: Readonly<Record<string, string>>): HTMLElement {
  const element = document.createElement("a");

  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, value);
  }

  return element;
}

describe("analytics CTA attributes", () => {
  it("reads back exactly the CTA its attributes were written from", () => {
    fc.assert(
      fc.property(ctaProperties, (properties) => {
        const element = elementWith({ ...analyticsCtaAttributes(properties) });

        expect(element.matches(ANALYTICS_CTA_SELECTOR)).toBe(true);
        expect(readAnalyticsCta(element)).toEqual(properties);
      }),
    );
  });

  it.each<CtaClickedProperties>([
    { cta: analyticsCtas[0], location: analyticsCtaLocations[0] },
    { cta: analyticsCtas[0], location: analyticsCtaLocations[0], plan: planKeys[0] },
  ])("reads back %o", (properties) => {
    expect(readAnalyticsCta(elementWith({ ...analyticsCtaAttributes(properties) }))).toEqual(
      properties,
    );
  });

  it("reads nothing from an element whose CTA attributes are missing or unknown", () => {
    expect(readAnalyticsCta(elementWith({}))).toBeNull();
    expect(
      readAnalyticsCta(
        elementWith({ "data-analytics-cta": "buy_now", "data-analytics-location": "footer" }),
      ),
    ).toBeNull();
  });
});
