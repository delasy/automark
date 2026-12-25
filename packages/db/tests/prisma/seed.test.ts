import type { PrismaClient } from "@prisma/client";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { seedDatabase } from "../../prisma/seed.js";
import { TEST_USERS } from "../../src/constants.js";
import type { RemoteD1Values } from "../../src/env.js";
import { type ScratchD1, selectRows, sharedScratchD1Template } from "../helpers/scratch-d1.js";

const { database, envValue } = vi.hoisted(() => ({
  database: { client: undefined as PrismaClient | undefined },
  envValue: { NODE_ENV: "development" } as RemoteD1Values & { NODE_ENV: string },
}));

vi.mock("../../src/env.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/env.js")>()),
  env: envValue,
}));

vi.mock("../../src/node.js", () => ({
  disconnectDatabase: vi.fn(async () => undefined),
  prisma: new Proxy(
    {},
    {
      get: (_target, property) => {
        if (database.client === undefined) {
          throw new Error(`seed.ts used prisma.${String(property)} with no scratch D1 connected`);
        }

        const client = database.client;
        const value: unknown = Reflect.get(client, property, client);
        return typeof value === "function" ? value.bind(client) : value;
      },
    },
  ),
}));

vi.mock("better-auth", () => ({
  betterAuth: vi.fn(() => ({
    $context: Promise.resolve({
      password: { hash: async (password: string) => `hashed:${password}` },
    }),
  })),
}));
vi.mock("better-auth/adapters/prisma", () => ({ prismaAdapter: vi.fn(() => ({})) }));

const SCRATCH_TIMEOUT_MS = 120_000;
const REMOTE: Required<RemoteD1Values> = {
  CLOUDFLARE_ACCOUNT_ID: "account",
  CLOUDFLARE_D1_TOKEN: "token",
  CLOUDFLARE_DATABASE_ID: "database",
};

async function seedTwice(scratch: ScratchD1): Promise<void> {
  const log = vi.spyOn(console, "log").mockImplementation(() => undefined);

  try {
    await scratch.connect(async (client) => {
      database.client = client;

      try {
        await seedDatabase();
        await seedDatabase();
      } finally {
        database.client = undefined;
      }
    });
  } finally {
    log.mockRestore();
  }
}

describe("seedDatabase target", () => {
  afterEach(() => {
    for (const key of Object.keys(REMOTE)) {
      Reflect.deleteProperty(envValue, key);
    }
  });

  it("refuses a remote D1 before it touches the database", async () => {
    Object.assign(envValue, REMOTE);

    await expect(seedDatabase()).rejects.toThrow("db:seed seeds this checkout's local D1 only");
  });

  it("refuses when even one remote D1 variable is set", async () => {
    Object.assign(envValue, { CLOUDFLARE_D1_TOKEN: REMOTE.CLOUDFLARE_D1_TOKEN });

    await expect(seedDatabase()).rejects.toThrow("db:seed seeds this checkout's local D1 only");
  });
});

describe("seedDatabase on a local D1, run twice", () => {
  let scratch: ScratchD1;

  beforeAll(async () => {
    scratch = sharedScratchD1Template().open();
    await seedTwice(scratch);
  }, SCRATCH_TIMEOUT_MS);

  afterAll(() => {
    scratch.remove();
  });

  it("seeds every test user once, verified", () => {
    const users = scratch.read((db) =>
      selectRows(db, 'SELECT "email", "emailVerified" FROM "user"'),
    );

    expect(users).toHaveLength(TEST_USERS.length);
    expect(users).toEqual(
      expect.arrayContaining(TEST_USERS.map((user) => ({ email: user.email, emailVerified: 1 }))),
    );
  });

  it("gives every test user one password sign-in with the hashed password", () => {
    const accounts = scratch.read((db) =>
      selectRows(
        db,
        `SELECT "user"."email", "account"."password" FROM "account"
           JOIN "user" ON "user"."id" = "account"."userId"
           WHERE "account"."providerId" = 'credential'`,
      ),
    );

    expect(accounts).toHaveLength(TEST_USERS.length);
    expect(accounts).toEqual(
      expect.arrayContaining(
        TEST_USERS.map((user) => ({ email: user.email, password: `hashed:${user.password}` })),
      ),
    );
  });

  it("gives every test user one personal organization they own and last used", () => {
    const organizations = scratch.read((db) =>
      selectRows(
        db,
        `SELECT "user"."email", "organization_member"."role",
           "user"."lastOrganizationId" = "organization_member"."organizationId" AS "lastUsed"
           FROM "organization_member" JOIN "user" ON "user"."id" = "organization_member"."userId"`,
      ),
    );

    expect(organizations).toHaveLength(TEST_USERS.length);
    expect(organizations).toEqual(
      expect.arrayContaining(
        TEST_USERS.map((user) => ({ email: user.email, role: "owner", lastUsed: 1 })),
      ),
    );
  });
});
