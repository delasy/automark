import {
  BillingIntervalSchema,
  TeamPlanKeySchema,
  TeamPlanStatusSchema,
  TeamRoleSchema,
} from "@automark/storage-values";
import { BillingInterval, TeamPlan, TeamRole, TeamSubscriptionStatus } from "@prisma/client";
import { describe, expect, it } from "vitest";
import type { ZodEnum } from "zod";

const compatibilities = [
  ["BillingInterval", BillingInterval, BillingIntervalSchema],
  ["TeamPlan", TeamPlan, TeamPlanKeySchema],
  ["TeamSubscriptionStatus", TeamSubscriptionStatus, TeamPlanStatusSchema],
  ["TeamRole", TeamRole, TeamRoleSchema],
] as const satisfies ReadonlyArray<readonly [string, Record<string, string>, ZodEnum]>;

describe("storage-value compatibility with Prisma enums", () => {
  it.each(compatibilities)("keeps %s in exact lockstep", (_name, prismaEnum, schema) => {
    expect([...schema.options].sort()).toEqual(Object.values(prismaEnum).sort());
  });
});
