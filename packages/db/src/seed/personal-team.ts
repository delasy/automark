import type { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";

export async function ensurePersonalTeam(
  prisma: Prisma.TransactionClient,
  userId: string,
  userName: string,
): Promise<string> {
  const existing = await prisma.teamMember.findFirst({
    where: { userId, team: { deletedAt: null } },
    select: { teamId: true },
  });

  if (existing) {
    await prisma.user.update({ where: { id: userId }, data: { lastTeamId: existing.teamId } });
    return existing.teamId;
  }

  const team = await prisma.team.create({
    data: {
      name: `${userName}'s Team`,
      slug: `team-${randomUUID().slice(0, 8)}`,
      members: { create: { userId, role: "owner" } },
    },
  });

  await prisma.user.update({ where: { id: userId }, data: { lastTeamId: team.id } });
  return team.id;
}
