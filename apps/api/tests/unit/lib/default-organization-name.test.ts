import { organization } from "@huglead/shared/constants";
import { organizationNameSchema } from "@huglead/shared/validators";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { defaultOrganizationName } from "../../../src/lib/default-organization-name.js";

const OWNER_MAX_LENGTH = organization.name.MAX_LENGTH - "'s organization".length;

const accountName = fc.oneof(
  fc.string({ unit: "grapheme", maxLength: 120 }),
  fc.string({ unit: "binary", maxLength: 120 }),
  fc.constantFrom("", " ", "<b>", "www.example.com", "Visit https://example.com now"),
);

describe("defaultOrganizationName", () => {
  it("names the organization after its owner", () => {
    expect(defaultOrganizationName(" Ada Lovelace ")).toBe("Ada Lovelace's organization");
  });

  it("cuts a long account name so the whole organization name fits", () => {
    expect(defaultOrganizationName("a".repeat(200))).toBe(
      `${"a".repeat(OWNER_MAX_LENGTH)}'s organization`,
    );
  });

  it("does not leave half an emoji where it cuts", () => {
    const kept = "a".repeat(OWNER_MAX_LENGTH - 1);

    expect(defaultOrganizationName(`${kept}\u{1F680}rocket`)).toBe(`${kept}'s organization`);
  });

  it.each(["", "   ", "<script>", "www.example.com", "Ada https://example.com"])(
    "falls back to My organization for the account name %j",
    (name) => {
      expect(defaultOrganizationName(name)).toBe("My organization");
    },
  );

  it("gives every account name an organization name the rules accept", () => {
    fc.assert(
      fc.property(accountName, (name) => {
        const organizationName = defaultOrganizationName(name);

        expect(organizationNameSchema.safeParse(organizationName).data).toBe(organizationName);
      }),
    );
  });
});
