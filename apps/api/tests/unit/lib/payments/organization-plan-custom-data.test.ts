import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { OrganizationPlanCustomDataSchema } from "../../../../src/lib/payments/organization-plan-custom-data.js";

describe("OrganizationPlanCustomDataSchema", () => {
  it("reads the same organization from the current form and from the one written before the rename", () => {
    fc.assert(
      fc.property(fc.uuid(), (id) => {
        const current = { kind: "organization_plan", organizationId: id };

        expect(OrganizationPlanCustomDataSchema.parse(current)).toEqual(current);
        expect(OrganizationPlanCustomDataSchema.parse({ kind: "team_plan", teamId: id })).toEqual(
          current,
        );
      }),
    );
  });

  it.each([
    ["another kind", { kind: "top_up", organizationId: "0b0e7f0c-5d0b-4b0f-9a53-2f6f1b7f4c11" }],
    ["an id that is no uuid", { kind: "team_plan", teamId: "1" }],
    ["no id", { kind: "organization_plan" }],
    ["nothing", null],
  ])("refuses %s", (_case, customData) => {
    expect(OrganizationPlanCustomDataSchema.safeParse(customData).success).toBe(false);
  });
});
