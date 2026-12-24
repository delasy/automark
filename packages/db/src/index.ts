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
} from "@huglead/storage-values";
export * from "@prisma/client";
export * from "./constants.js";
export * from "./d1-client.js";
export * from "./d1-columns.js";
export * from "./parse-env.js";
export * from "./repositories/index.js";

export type { Lead } from "./repositories/lead.repository.js";
export type { Product } from "./repositories/product.repository.js";
export type { SignalQuery } from "./repositories/signal-query.repository.js";
export type { TeamInvite } from "./repositories/team-invite.repository.js";
export type { TeamMember } from "./repositories/team-member.repository.js";
export type {
  TeamSubscription,
  TeamSubscriptionCreate,
  TeamSubscriptionUpdate,
} from "./repositories/team-subscription.repository.js";
export type { Team } from "./repositories/team.repository.js";
