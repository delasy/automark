import type {
  Lead,
  Person,
  Prisma,
  PrismaClient,
  Product,
  Signal,
  SignalQuery,
  Team,
  TeamSubscription,
  User,
} from "@prisma/client";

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

export async function seedSubscription(
  client: PrismaClient,
  teamId: string,
  data: Partial<Prisma.TeamSubscriptionUncheckedCreateInput> = {},
): Promise<TeamSubscription> {
  return client.teamSubscription.create({
    data: {
      teamId,
      plan: "solo",
      status: "active",
      paddleSubscriptionId: `sub_${teamId}`,
      ...data,
    },
  });
}

export async function seedMember(
  client: PrismaClient,
  teamId: string,
  userId: string,
  role: "owner" | "admin" | "member" = "member",
): Promise<void> {
  await client.teamMember.create({ data: { teamId, userId, role } });
}

export async function seedProduct(
  client: PrismaClient,
  id: string,
  teamId: string,
  data: Partial<Prisma.ProductUncheckedCreateInput> = {},
): Promise<Product> {
  return client.product.create({
    data: {
      id,
      teamId,
      url: `https://${id.replaceAll("_", "-")}.example`,
      name: id,
      competitors: [],
      painPoints: [],
      exclusions: [],
      ...data,
    },
  });
}

export async function seedQuery(
  client: PrismaClient,
  id: string,
  data: Partial<Prisma.SignalQueryUncheckedCreateInput> = {},
): Promise<SignalQuery> {
  return client.signalQuery.create({
    data: {
      id,
      fingerprint: `reddit:asking:${id}`,
      source: "reddit",
      kind: "asking",
      spec: { type: "phrase", phrase: id },
      intervalMinutes: 180,
      nextRunAt: new Date("2026-06-01T00:00:00.000Z"),
      ...data,
    },
  });
}

export async function seedSignal(
  client: PrismaClient,
  id: string,
  data: Partial<Prisma.SignalUncheckedCreateInput> = {},
): Promise<Signal> {
  return client.signal.create({
    data: {
      id,
      source: "reddit",
      externalId: id,
      kind: "asking",
      url: `https://forum.example/${id}`,
      text: `Invented post ${id}`,
      postedAt: new Date("2026-06-01T00:00:00.000Z"),
      ...data,
    },
  });
}

export async function seedPerson(
  client: PrismaClient,
  id: string,
  data: Partial<Prisma.PersonUncheckedCreateInput> = {},
): Promise<Person> {
  return client.person.create({
    data: { id, profileUrl: `https://forum.example/user/${id}`, ...data },
  });
}

export async function seedLead(
  client: PrismaClient,
  id: string,
  owner: Pick<Prisma.LeadUncheckedCreateInput, "productId" | "teamId">,
  data: Partial<Prisma.LeadUncheckedCreateInput> = {},
): Promise<Lead> {
  return client.lead.create({
    data: { id, personKey: `reddit:${id}`, topScore: 80, messages: {}, ...owner, ...data },
  });
}
