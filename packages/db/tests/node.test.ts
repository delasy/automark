import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { unstable_readConfig } from "wrangler";

const { disconnect, dispose, envValue, openLocalD1, prismaD1Constructor, useD1Source } = vi.hoisted(
  () => ({
    disconnect: vi.fn(async () => undefined),
    dispose: vi.fn(async () => undefined),
    envValue: {} as Record<string, string | undefined>,
    openLocalD1: vi.fn(),
    prismaD1Constructor: vi.fn(),
    useD1Source: vi.fn(),
  }),
);

vi.mock("@prisma/adapter-d1", () => ({
  PrismaD1: class {
    public constructor(source: unknown) {
      prismaD1Constructor(source);
    }
  },
}));

vi.mock("../src/d1-client.js", () => ({ useD1Source }));
vi.mock("../src/env.js", () => ({ env: envValue }));
vi.mock("../src/index.js", () => ({ prisma: { $disconnect: disconnect } }));
vi.mock("../src/local-d1.js", () => ({ openLocalD1 }));

const WRANGLER_CONFIG = path.join(import.meta.dirname, "..", "wrangler.jsonc");
const localDatabase = { name: "local-DB" };

async function loadNode(): Promise<typeof import("../src/node.js")> {
  vi.resetModules();
  return import("../src/node.js");
}

function registeredResolver(): () => Promise<unknown> {
  const resolve = useD1Source.mock.calls.at(-1)?.[0] as (() => Promise<unknown>) | undefined;

  if (resolve === undefined) {
    throw new Error("no D1 source was registered");
  }

  return resolve;
}

beforeEach(() => {
  vi.clearAllMocks();

  for (const key of Object.keys(envValue)) {
    delete envValue[key];
  }

  openLocalD1.mockResolvedValue({ database: localDatabase, dispose });
});

describe("@huglead/db/node", () => {
  it("registers a D1 source on import, so a Node entry point only has to import it", async () => {
    await loadNode();

    expect(useD1Source).toHaveBeenCalledTimes(1);
    expect(registeredResolver()).toBeTypeOf("function");
  });

  it("resolves the checkout's miniflare database when no account credentials are set", async () => {
    const { remoteDatabaseId } = await loadNode();

    await registeredResolver()();

    expect(remoteDatabaseId).toBeNull();
    expect(openLocalD1).toHaveBeenCalledExactlyOnceWith({
      databaseId: unstable_readConfig({ config: WRANGLER_CONFIG }).d1_databases[0]?.database_id,
      persistPath: expect.stringMatching(/\.wrangler\/state\/v3$/u),
    });
    expect(prismaD1Constructor).toHaveBeenCalledExactlyOnceWith(localDatabase);
  });

  it("opens the local database once however many times the source is resolved", async () => {
    await loadNode();

    await registeredResolver()();
    await registeredResolver()();

    expect(openLocalD1).toHaveBeenCalledTimes(1);
    expect(prismaD1Constructor).toHaveBeenCalledTimes(2);
  });

  it("reaches a deployed database over the HTTP API when all three credentials are set", async () => {
    envValue.CLOUDFLARE_ACCOUNT_ID = "account";
    envValue.CLOUDFLARE_D1_TOKEN = "token";
    envValue.CLOUDFLARE_DATABASE_ID = "database";

    const { remoteDatabaseId } = await loadNode();
    await registeredResolver()();

    expect(remoteDatabaseId).toBe("database");
    expect(openLocalD1).not.toHaveBeenCalled();
    expect(prismaD1Constructor).toHaveBeenCalledExactlyOnceWith({
      CLOUDFLARE_ACCOUNT_ID: "account",
      CLOUDFLARE_D1_TOKEN: "token",
      CLOUDFLARE_DATABASE_ID: "database",
    });
  });

  it("disposes the local database on disconnect and re-registers, dropping the stale adapter", async () => {
    const { disconnectDatabase } = await loadNode();
    await registeredResolver()();

    await disconnectDatabase();

    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(useD1Source).toHaveBeenCalledTimes(2);
  });

  it("only disconnects the client when no local database was ever opened", async () => {
    const { disconnectDatabase } = await loadNode();

    await disconnectDatabase();

    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(dispose).not.toHaveBeenCalled();
    expect(useD1Source).toHaveBeenCalledTimes(1);
  });
});
