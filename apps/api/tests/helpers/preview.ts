import { type Prisma, prisma, type Product, repositories } from "@huglead/db";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { previewConstants } from "../../src/engine/preview/constants.js";
import type { PreviewStart } from "../../src/services/preview.service.js";

const { searchMs, windowMs } = previewConstants;

export const ORGANIZATION_SLUG_PREFIX = "engine-test-";

export function endWhenStartedAgo(ms: number): Date {
  return new Date(Date.now() - ms + windowMs);
}

export const previewTimes = {
  ended: () => endWhenStartedAgo(windowMs),
  searching: () => endWhenStartedAgo(0),
  searched: () => endWhenStartedAgo(searchMs),
};

export async function seedUnpaid(
  data: Partial<Prisma.ProductUncheckedCreateInput> = {},
  organization: Partial<Prisma.OrganizationUncheckedCreateInput> = {},
): Promise<Product> {
  const key = randomUUID();
  const { id: organizationId } = await prisma.organization.create({
    data: { name: "Unpaid", slug: `${ORGANIZATION_SLUG_PREFIX}${key}`, ...organization },
  });
  const { id } = await prisma.product.create({
    data: {
      organizationId,
      url: `https://${key}.example`,
      name: "Acme",
      offer: "Reminds late payers",
      icp: "Owners of small design studios",
      status: "ready",
      competitors: [],
      painPoints: [],
      exclusions: [],
      ...data,
    },
  });

  const product = await repositories.product.findById(id);
  assert.ok(product !== null);

  return product;
}

export async function subscribePaying(
  organizationId: string,
  status: Prisma.OrganizationSubscriptionUncheckedCreateInput["status"] = "active",
): Promise<void> {
  await prisma.organizationSubscription.create({
    data: {
      organizationId,
      plan: "organization",
      status,
      paddleSubscriptionId: `sub_preview_${randomUUID()}`,
    },
  });
}

export async function seedStarter(email: string): Promise<PreviewStart["user"]> {
  const { id } = await prisma.user.create({
    data: { id: randomUUID(), name: "Robin Invented", email, emailVerified: true },
  });

  return { email, emailVerified: true, id };
}

export async function seedOwned(
  { id: userId }: Pick<PreviewStart["user"], "id">,
  data: Partial<Prisma.ProductUncheckedCreateInput> = {},
): Promise<Product> {
  return seedUnpaid(data, { members: { create: { userId, role: "owner" } } });
}

export async function deleteStarters(): Promise<void> {
  await prisma.user.deleteMany({ where: { name: "Robin Invented" } });
}

export async function costRows(productId: string) {
  return prisma.providerUsage.findMany({
    where: { productId },
    select: { costMicros: true, operation: true, units: true },
    orderBy: [{ createdAt: "asc" }, { operation: "asc" }],
  });
}
