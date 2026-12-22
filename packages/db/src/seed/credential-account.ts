import type { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";

export async function upsertCredentialAccount(
  prisma: Prisma.TransactionClient,
  userId: string,
  passwordHash: string,
): Promise<void> {
  const existing = await prisma.account.findFirst({
    where: { userId, providerId: "credential" },
  });

  if (existing) {
    await prisma.account.update({
      data: { password: passwordHash },
      where: { id: existing.id },
    });

    return;
  }

  await prisma.account.create({
    data: {
      id: randomUUID(),
      accountId: userId,
      providerId: "credential",
      userId,
      password: passwordHash,
    },
  });
}
