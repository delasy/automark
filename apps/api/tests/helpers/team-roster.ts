import { prisma } from "@huglead/db";
import { randomUUID } from "node:crypto";
import type { SessionTestUser } from "./session-client.js";

export interface TeamRoster {
  admin: SessionTestUser;
  member: SessionTestUser;
  owner: SessionTestUser;
  teamId: string;
}

const teamIds: string[] = [];
const userIds: string[] = [];

export async function seedUser(): Promise<SessionTestUser> {
  const id = randomUUID();
  const user = { id, email: `${id}@example.com` };

  await prisma.user.create({ data: { ...user, name: "Roster User", emailVerified: true } });
  userIds.push(id);
  return user;
}

export async function seedPaidTeam(): Promise<TeamRoster> {
  const [owner, admin, member] = await Promise.all([seedUser(), seedUser(), seedUser()]);
  const teamId = randomUUID();

  await prisma.team.create({
    data: {
      id: teamId,
      name: "Roster Team",
      slug: `roster-${teamId}`,
      members: {
        create: [
          { userId: owner.id, role: "owner" },
          { userId: admin.id, role: "admin" },
          { userId: member.id, role: "member" },
        ],
      },
      subscription: {
        create: { plan: "team", status: "active", paddleSubscriptionId: `sub_${teamId}` },
      },
    },
  });
  teamIds.push(teamId);
  return { admin, member, owner, teamId };
}

export async function endPlan({ teamId }: Pick<TeamRoster, "teamId">): Promise<void> {
  await prisma.teamSubscription.update({ where: { teamId }, data: { status: "canceled" } });
}

export async function removeSeededTeams(): Promise<void> {
  await prisma.team.deleteMany({ where: { id: { in: teamIds.splice(0) } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds.splice(0) } } });
}
