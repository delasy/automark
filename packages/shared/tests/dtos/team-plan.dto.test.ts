import { TeamPlanStatusSchema } from "@huglead/storage-values";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  TeamAccessStateSchema,
  TeamPlanSchema,
  toTeamPlanDto,
  type TeamPlanViewInput,
} from "../../src/dtos/team-plan.dto.js";

const instant = fc.date({
  max: new Date("2099-12-31T23:59:59.999Z"),
  min: new Date("2000-01-01T00:00:00.000Z"),
  noInvalidDate: true,
});

const view: fc.Arbitrary<TeamPlanViewInput> = fc.record({
  accessState: fc.constantFrom(...TeamAccessStateSchema.options),
  cancelsAt: fc.option(instant, { nil: null }),
  currentPeriodEnd: fc.option(instant, { nil: null }),
  currentPeriodStart: fc.option(instant, { nil: null }),
  status: fc.option(fc.constantFrom(...TeamPlanStatusSchema.options), { nil: null }),
});

function isoOrNull(value: Date | null): string | null {
  return value === null ? null : value.toISOString();
}

describe("toTeamPlanDto", () => {
  it("shows any subscription state and the viewer's rights as a view the schema accepts, with ISO timestamps", () => {
    fc.assert(
      fc.property(view, fc.boolean(), (input, canManage) => {
        const dto = toTeamPlanDto(input, canManage);

        expect(dto).toEqual({
          accessState: input.accessState,
          cancelsAt: isoOrNull(input.cancelsAt),
          canManage,
          currentPeriodEnd: isoOrNull(input.currentPeriodEnd),
          currentPeriodStart: isoOrNull(input.currentPeriodStart),
          status: input.status,
        });
        expect(TeamPlanSchema.safeParse(dto).success).toBe(true);
      }),
    );
  });
});
