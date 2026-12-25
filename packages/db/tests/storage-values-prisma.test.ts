import {
  BillingIntervalSchema,
  LeadEventTypeSchema,
  LeadStatusSchema,
  MessageChannelSchema,
  OrganizationPlanKeySchema,
  OrganizationPlanStatusSchema,
  OrganizationRoleSchema,
  ProductQueryOriginSchema,
  ProductStatusSchema,
  SignalKindSchema,
  SignalQueryStatusSchema,
  SignalSourceSchema,
  UsageProviderSchema,
} from "@huglead/storage-values";
import {
  BillingInterval,
  LeadEventType,
  LeadStatus,
  MessageChannel,
  OrganizationPlan,
  OrganizationRole,
  OrganizationSubscriptionStatus,
  ProductQueryOrigin,
  ProductStatus,
  SignalKind,
  SignalQueryStatus,
  SignalSource,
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
  ["OrganizationPlan", OrganizationPlan, OrganizationPlanKeySchema],
  ["OrganizationSubscriptionStatus", OrganizationSubscriptionStatus, OrganizationPlanStatusSchema],
  ["OrganizationRole", OrganizationRole, OrganizationRoleSchema],
  ["UsageProvider", UsageProvider, UsageProviderSchema],
] as const satisfies ReadonlyArray<readonly [string, Record<string, string>, ZodEnum]>;

describe("storage-value compatibility with Prisma enums", () => {
  it.each(compatibilities)("keeps %s in exact lockstep", (_name, prismaEnum, schema) => {
    expect([...schema.options].sort()).toEqual(Object.values(prismaEnum).sort());
  });
});
