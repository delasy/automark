import {
  BillingIntervalSchema,
  LeadEventTypeSchema,
  LeadStatusSchema,
  MessageChannelSchema,
  ProductQueryOriginSchema,
  ProductStatusSchema,
  SignalKindSchema,
  SignalQueryStatusSchema,
  SignalSourceSchema,
  TeamPlanKeySchema,
  TeamPlanStatusSchema,
  TeamRoleSchema,
  UsageProviderSchema,
} from "@huglead/storage-values";
import {
  BillingInterval,
  LeadEventType,
  LeadStatus,
  MessageChannel,
  ProductQueryOrigin,
  ProductStatus,
  SignalKind,
  SignalQueryStatus,
  SignalSource,
  TeamPlan,
  TeamRole,
  TeamSubscriptionStatus,
  UsageProvider,
} from "@prisma/client";
import { describe, expect, it } from "vitest";
import type { ZodEnum } from "zod";

const compatibilities = [
  ["BillingInterval", BillingInterval, BillingIntervalSchema],
  ["LeadEventType", LeadEventType, LeadEventTypeSchema],
  ["LeadStatus", LeadStatus, LeadStatusSchema],
  ["MessageChannel", MessageChannel, MessageChannelSchema],
  ["ProductQueryOrigin", ProductQueryOrigin, ProductQueryOriginSchema],
  ["ProductStatus", ProductStatus, ProductStatusSchema],
  ["SignalKind", SignalKind, SignalKindSchema],
  ["SignalQueryStatus", SignalQueryStatus, SignalQueryStatusSchema],
  ["SignalSource", SignalSource, SignalSourceSchema],
  ["TeamPlan", TeamPlan, TeamPlanKeySchema],
  ["TeamSubscriptionStatus", TeamSubscriptionStatus, TeamPlanStatusSchema],
  ["TeamRole", TeamRole, TeamRoleSchema],
  ["UsageProvider", UsageProvider, UsageProviderSchema],
] as const satisfies ReadonlyArray<readonly [string, Record<string, string>, ZodEnum]>;

describe("storage-value compatibility with Prisma enums", () => {
  it.each(compatibilities)("keeps %s in exact lockstep", (_name, prismaEnum, schema) => {
    expect([...schema.options].sort()).toEqual(Object.values(prismaEnum).sort());
  });
});
