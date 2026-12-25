import type { Prisma } from "@prisma/client";
import { PrismaClient } from "@prisma/client";
import { createLazyPrismaClient } from "./d1-client.js";
import { env } from "./env.js";
import { createRepositories } from "./repositories/index.js";

declare global {
  var __prisma: PrismaClient | undefined;
}

export const prisma: PrismaClient = globalThis.__prisma ?? createLazyPrismaClient();

if (env.NODE_ENV !== "production") {
  globalThis.__prisma = prisma;
}

export const repositories = createRepositories(prisma);

export async function runNonAtomicSequence<T>(
  run: (client: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return run(prisma);
}

export {
  BillingInterval,
  BuyingEvent,
  CampaignGoal,
  foundLeadStatuses,
  LeadEventType,
  LeadStatus,
  MessageChannel,
  MessageMode,
  OrganizationPlan,
  OrganizationRole,
  OrganizationSubscriptionStatus,
  ownAccountNames,
  ProductQueryOrigin,
  ProductStatus,
  RejectionCode,
  SignalKind,
  SignalQueryStatus,
  SignalSource,
  UsageProvider,
} from "@huglead/storage-values";
export * from "@prisma/client";
export * from "./constants.js";
export * from "./d1-client.js";
export * from "./d1-columns.js";
export * from "./parse-env.js";
export * from "./repositories/index.js";

export type { Lead } from "./repositories/lead.repository.js";
export type { OrganizationInvite } from "./repositories/organization-invite.repository.js";
export type { OrganizationMember } from "./repositories/organization-member.repository.js";
export type {
  OrganizationSubscription,
  OrganizationSubscriptionCreate,
  OrganizationSubscriptionUpdate,
} from "./repositories/organization-subscription.repository.js";
export type { Organization } from "./repositories/organization.repository.js";
export type { Product } from "./repositories/product.repository.js";
export type { SignalQuery } from "./repositories/signal-query.repository.js";
