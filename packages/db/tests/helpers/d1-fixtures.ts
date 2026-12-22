import type { Prisma, PrismaClient, Team, User } from "@prisma/client";

type SeedRow<Input, Key extends keyof Input> = Partial<Input> & Required<Pick<Input, Key>>;

export function pick<T>(items: readonly T[], index: number): T {
  const item = items[index % items.length];

  if (item === undefined) {
    throw new Error("pick needs a non-empty list");
  }

  return item;
}

function userInput(
  id: string,
  data: Partial<Prisma.UserCreateManyInput>,
): Prisma.UserCreateManyInput {
  return { id, name: id, email: `${id}@example.com`, ...data };
}

export async function seedUser(
  client: PrismaClient,
  id: string,
  data: Partial<Prisma.UserUncheckedCreateInput> = {},
): Promise<User> {
  return client.user.create({ data: userInput(id, data) });
}

export async function seedUsers(
  client: PrismaClient,
  rows: readonly SeedRow<Prisma.UserCreateManyInput, "id">[],
): Promise<void> {
  await client.user.createMany({ data: rows.map((row) => userInput(row.id, row)) });
}

export async function seedTeam(
  client: PrismaClient,
  id: string,
  data: Partial<Prisma.TeamUncheckedCreateInput> = {},
): Promise<Team> {
  return client.team.create({ data: { id, name: id, slug: id.replaceAll("_", "-"), ...data } });
}

export async function seedMember(
  client: PrismaClient,
  teamId: string,
  userId: string,
  role: "owner" | "admin" | "member" = "member",
): Promise<void> {
  await client.teamMember.create({ data: { teamId, userId, role } });
}
