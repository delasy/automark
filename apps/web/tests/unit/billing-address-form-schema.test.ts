import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { BillingAddressFormSchema } from "../../src/components/organizations/billing/billing-address-form-schema";

const blankCountry = fc.stringMatching(/^\s*$/);

const padding = fc.stringMatching(/^ {0,2}$/);

const malformedCountry = fc
  .tuple(
    padding,
    fc.oneof(
      fc.stringMatching(/^[A-Za-z]$/),
      fc.stringMatching(/^[A-Za-z]{3,5}$/),
      fc.stringMatching(/^\d{1,2}$/),
    ),
    padding,
  )
  .map((parts) => parts.join(""));

function countryError(country: string): string | undefined {
  return BillingAddressFormSchema.shape.country.safeParse(country).error?.issues[0]?.message;
}

describe("BillingAddressFormSchema country", () => {
  it("asks to select a country when the country is blank or only whitespace", () => {
    fc.assert(
      fc.property(blankCountry, (country) => {
        expect(countryError(country)).toBe("Select a country");
      }),
    );
  });

  it("keeps the two-letter format hint for a country that is filled in but malformed", () => {
    fc.assert(
      fc.property(malformedCountry, (country) => {
        expect(countryError(country)).toBe("Use a two-letter ISO country code");
      }),
    );
  });
});
