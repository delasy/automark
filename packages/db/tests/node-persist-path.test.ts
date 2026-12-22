import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it, vi } from "vitest";

const PROXY_TIMEOUT_MS = 60_000;
const OBJECT_DIR = path.join("d1", "miniflare-D1DatabaseObject");

let persistDir: string | null = null;

function probeRows(file: string): unknown[] {
  const db = new DatabaseSync(file);

  try {
    return db.prepare("SELECT id FROM persist_probe").all();
  } finally {
    db.close();
  }
}

function probeRowsPerDatabase(dir: string): unknown[][] {
  return readdirSync(path.join(dir, OBJECT_DIR))
    .filter((name) => name.endsWith(".sqlite") && name !== "metadata.sqlite")
    .map((name) => probeRows(path.join(dir, OBJECT_DIR, name)));
}

afterEach(() => {
  vi.unstubAllEnvs();

  if (persistDir !== null) {
    rmSync(persistDir, { recursive: true, force: true });
    persistDir = null;
  }
});

describe("@automark/db/node with LOCAL_D1_PERSIST_PATH", () => {
  it(
    "writes the local D1 database under that path instead of the checkout's state",
    async () => {
      const dir = mkdtempSync(path.join(tmpdir(), "automark-db-persist-"));
      persistDir = dir;
      vi.stubEnv("LOCAL_D1_PERSIST_PATH", dir);
      vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", undefined);
      vi.stubEnv("CLOUDFLARE_D1_TOKEN", undefined);
      vi.stubEnv("CLOUDFLARE_DATABASE_ID", undefined);

      const { createPrismaClient, disconnectDatabase } = await import("../src/node.js");
      const client = createPrismaClient();

      try {
        await client.$executeRawUnsafe("CREATE TABLE persist_probe (id INTEGER PRIMARY KEY)");
        await client.$executeRawUnsafe("INSERT INTO persist_probe (id) VALUES (7)");
      } finally {
        await client.$disconnect();
        await disconnectDatabase();
      }

      expect(probeRowsPerDatabase(dir)).toEqual([[{ id: 7 }]]);
    },
    PROXY_TIMEOUT_MS,
  );
});
