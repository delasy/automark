import type { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";

export async function ensurePersonalOrganization(
  prisma: Prisma.TransactionClient,
  userId: string,
  userName: string,
): Promise<string> {
  const existing = await prisma.organizationMember.findFirst({
    where: { userId, organization: { deletedAt: null } },
    select: { organizationId: true },
  });

  if (existing) {
    await prisma.user.update({
      where: { id: userId },
      data: { lastOrganizationId: existing.organizationId },
    });
    return existing.organizationId;
  }

  const organization = await prisma.organization.create({
    data: {
      name: `${userName}'s Organization`,
      slug: `org-${randomUUID().slice(0, 8)}`,
      members: { create: { userId, role: "owner" } },
    },
  });

  await prisma.user.update({
    where: { id: userId },
    data: { lastOrganizationId: organization.id },
  });
  return organization.id;
}
