import { prisma } from "@huglead/db";
import { randomUUID } from "node:crypto";
import type { SessionTestUser } from "./session-client.js";

export interface OrganizationRoster {
  admin: SessionTestUser;
  member: SessionTestUser;
  owner: SessionTestUser;
  organizationId: string;
}

const organizationIds: string[] = [];
const userIds: string[] = [];

export async function seedUser(): Promise<SessionTestUser> {
  const id = randomUUID();
  const user = { id, email: `${id}@example.com` };

  await prisma.user.create({ data: { ...user, name: "Roster User", emailVerified: true } });
  userIds.push(id);
  return user;
}

export async function seedPaidOrganization(): Promise<OrganizationRoster> {
  const [owner, admin, member] = await Promise.all([seedUser(), seedUser(), seedUser()]);
  const organizationId = randomUUID();

  await prisma.organization.create({
    data: {
      id: organizationId,
      name: "Roster Organization",
      slug: `roster-${organizationId}`,
      members: {
        create: [
          { userId: owner.id, role: "owner" },
          { userId: admin.id, role: "admin" },
          { userId: member.id, role: "member" },
        ],
      },
      subscription: {
        create: {
          plan: "organization",
          status: "active",
          paddleSubscriptionId: `sub_${organizationId}`,
        },
      },
    },
  });
  organizationIds.push(organizationId);
  return { admin, member, owner, organizationId };
}

export async function endPlan({
  organizationId,
}: Pick<OrganizationRoster, "organizationId">): Promise<void> {
  await prisma.organizationSubscription.update({
    where: { organizationId },
    data: { status: "canceled" },
  });
}

export async function removeSeededOrganizations(): Promise<void> {
  await prisma.organization.deleteMany({ where: { id: { in: organizationIds.splice(0) } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds.splice(0) } } });
}
