import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import { TEST_USERS } from "../src/constants.js";
import { anyRemoteD1VariableSet, env, REMOTE_D1_VARIABLES } from "../src/env.js";
import { disconnectDatabase, prisma } from "../src/node.js";
import { upsertCredentialAccount } from "../src/seed/credential-account.js";
import { ensurePersonalOrganization } from "../src/seed/personal-organization.js";

const auth = betterAuth({
  baseURL: "http://localhost",
  secret: "seed-script-secret-not-used-for-password-hashing",
  database: prismaAdapter(prisma, { provider: "sqlite" }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
  },
});

function refuseRemoteDatabase(): void {
  if (anyRemoteD1VariableSet(env)) {
    throw new Error(
      `db:seed seeds this checkout's local D1 only, but ${REMOTE_D1_VARIABLES.join(", ")} ` +
        "point it at a remote D1.",
    );
  }
}

async function seedTestUsers(): Promise<void> {
  const ctx = await auth.$context;
  const passwordHashes = new Map<string, string>();

  for (const testUser of TEST_USERS) {
    const passwordHash =
      passwordHashes.get(testUser.password) ?? (await ctx.password.hash(testUser.password));
    passwordHashes.set(testUser.password, passwordHash);

    const user = await prisma.user.upsert({
      create: {
        id: randomUUID(),
        email: testUser.email,
        name: testUser.name,
        emailVerified: true,
      },
      update: {
        name: testUser.name,
        emailVerified: true,
      },
      where: {
        email: testUser.email,
      },
    });

    await upsertCredentialAccount(prisma, user.id, passwordHash);
    await ensurePersonalOrganization(prisma, user.id, user.name);

    console.log(`Seeded ${testUser.email}`);
  }
}

export async function seedDatabase(): Promise<void> {
  refuseRemoteDatabase();

  if (env.NODE_ENV !== "production") {
    await seedTestUsers();
  }
}

const invokedPath = process.argv[1];

if (typeof invokedPath === "string" && import.meta.url === pathToFileURL(invokedPath).href) {
  seedDatabase()
    .catch((err) => {
      console.error(err);
      process.exit(1);
    })
    .finally(async () => {
      await disconnectDatabase();
    });
}
