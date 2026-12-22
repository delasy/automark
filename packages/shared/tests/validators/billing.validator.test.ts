import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { billing } from "../../src/constants/billing.constant.js";
import type { UpdateBillingAddressBody } from "../../src/validators/billing.validator.js";
import { UpdateBillingAddressBodySchema } from "../../src/validators/billing.validator.js";
import { paddedText } from "./text-contract.js";

const baseBody: UpdateBillingAddressBody = {
  name: "Automark Inc",
  country: "US",
  line1: "1 Market St",
  line2: null,
  city: "San Francisco",
  state: null,
  postalCode: "94105",
};

describe("UpdateBillingAddressBodySchema", () => {
  it("rejects a billing name containing a link", () => {
    const result = UpdateBillingAddressBodySchema.safeParse({
      ...baseBody,
      name: "Pay at evil.com",
    });

    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.message)).toContain("Cannot contain links");
  });

  it("rejects a billing name containing angle brackets", () => {
    const result = UpdateBillingAddressBodySchema.safeParse({
      ...baseBody,
      name: "<Automark Inc>",
    });

    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.message)).toContain(
      "Cannot contain < or > characters",
    );
  });
});

describe.each(["line2", "state"] as const)("UpdateBillingAddressBodySchema %s", (field) => {
  it("stores a missing or blank optional line as null and any other line trimmed, up to the cap", () => {
    const optionalLine = fc.oneof(
      fc.constantFrom(undefined, null),
      paddedText({ minLength: 0, maxLength: billing.address.LINE_MAX_LENGTH }),
    );

    fc.assert(
      fc.property(optionalLine, (line) => {
        const trimmed = line?.trim() ?? "";
        const result = UpdateBillingAddressBodySchema.safeParse({ ...baseBody, [field]: line });

        expect(result.success).toBe(trimmed.length <= billing.address.LINE_MAX_LENGTH);

        if (result.success) {
          expect(result.data[field]).toBe(trimmed === "" ? null : trimmed);
        }
      }),
    );
  });
});
