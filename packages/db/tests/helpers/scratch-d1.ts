import type { D1Database } from "@cloudflare/workers-types";
import type { PrismaClient } from "@prisma/client";
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, inject } from "vitest";
import type { PlatformProxy } from "wrangler";
import * as z from "zod";
import { createPrismaClient, useD1Binding } from "../../src/d1-client.js";

const MIGRATIONS_DIR = fileURLToPath(new URL("../../migrations/", import.meta.url));
const D1_DIR = "d1";
const SCRATCH_START_TIMEOUT_MS = 120_000;
const OBJECT_DIR = path.join(D1_DIR, "miniflare-D1DatabaseObject");

const WRANGLER_CONFIG = {
  name: "automark-scratch-d1",
  compatibility_date: "2026-08-04",
  d1_databases: [{ binding: "DB", database_name: "scratch", database_id: "scratch" }],
};

export type SqlValue = string | number | null;
export type SqlRow = Record<string, SqlValue>;
export type TableSnapshot = Record<string, SqlRow[]>;

const SqlRowSchema = z.record(z.string(), z.union([z.string(), z.number(), z.null()]));
const TableNameSchema = z.object({ name: z.string() });

export interface ScratchRun<T> {
  result: T;
  statements: string[];
}

export interface ScratchD1 {
  read<T>(run: (db: DatabaseSync) => T): T;
  connect<T>(run: (client: PrismaClient) => Promise<T>): Promise<ScratchRun<T>>;
  remove(): void;
}

export interface ScratchD1Template {
  open(seed?: (db: DatabaseSync) => void): ScratchD1;
}

interface ScratchEnv {
  DB: D1Database;
}

type ScratchProxy = PlatformProxy<ScratchEnv>;

function scratchDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "automark-scratch-d1-"));
  writeFileSync(path.join(dir, "wrangler.jsonc"), JSON.stringify(WRANGLER_CONFIG));
  return dir;
}

async function startProxy(dir: string): Promise<ScratchProxy> {
  const { getPlatformProxy } = await import("wrangler");

  return getPlatformProxy<ScratchEnv>({
    configPath: path.join(dir, "wrangler.jsonc"),
    persist: { path: dir },
  });
}

function recordStatements(database: D1Database, statements: string[]): D1Database {
  return new Proxy(database, {
    get(target, property) {
      if (property === "prepare") {
        return (query: string) => {
          statements.push(query);
          return target.prepare(query);
        };
      }

      const value: unknown = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

function withDatabase<T>(file: string, run: (db: DatabaseSync) => T): T {
  const db = new DatabaseSync(file);

  try {
    return run(db);
  } finally {
    db.close();
  }
}

function applyMigrations(db: DatabaseSync): void {
  const names = readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith(".sql"))
    .sort();

  for (const name of names) {
    db.exec(readFileSync(path.join(MIGRATIONS_DIR, name), "utf8"));
  }
}

interface ScratchD1Location {
  dir: string;
  fileName: string;
}

declare module "vitest" {
  export interface ProvidedContext {
    scratchD1Template: ScratchD1Location;
  }
}

export async function buildScratchD1Template(): Promise<ScratchD1Location> {
  const dir = scratchDir();
  const proxy = await startProxy(dir);

  try {
    await proxy.env.DB.prepare("SELECT 1").first();
  } finally {
    await proxy.dispose();
  }

  const fileName = readdirSync(path.join(dir, OBJECT_DIR)).find(
    (name) => name.endsWith(".sqlite") && name !== "metadata.sqlite",
  );

  if (fileName === undefined) {
    throw new Error("Miniflare created no D1 database file");
  }

  withDatabase(path.join(dir, OBJECT_DIR, fileName), applyMigrations);
  return { dir, fileName };
}

interface ScratchCopy {
  dir: string;
  file: string;
}

function copyTemplate({ dir: templateDir, fileName }: ScratchD1Location): ScratchCopy {
  const dir = scratchDir();
  cpSync(path.join(templateDir, D1_DIR), path.join(dir, D1_DIR), { recursive: true });
  return { dir, file: path.join(dir, OBJECT_DIR, fileName) };
}

function openCopy(location: ScratchD1Location, seed?: (db: DatabaseSync) => void): ScratchD1 {
  const { dir, file } = copyTemplate(location);

  if (seed !== undefined) {
    withDatabase(file, seed);
  }

  return {
    read: (run) => withDatabase(file, run),
    connect: async (run) => {
      const statements: string[] = [];
      const scratch = await startProxy(dir);
      useD1Binding(recordStatements(scratch.env.DB, statements));
      const client = createPrismaClient();

      try {
        return { result: await run(client), statements };
      } finally {
        await client.$disconnect();
        await scratch.dispose();
      }
    },
    remove: () => rmSync(dir, { recursive: true, force: true }),
  };
}

export function sharedScratchD1Template(): ScratchD1Template {
  const location = inject("scratchD1Template");

  return {
    open: (seed) => openCopy(location, seed),
  };
}

interface ScratchPrisma {
  readonly client: PrismaClient;
  readonly statements: readonly string[];
  resetStatements(): void;
}

interface LiveScratch {
  client: PrismaClient;
  statements: string[];
  database: D1Database;
  tables: string[];
  dispose(): Promise<void>;
}

const RESET_TABLE_QUERY =
  "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' " +
  "AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\' AND name <> 'd1_migrations' ORDER BY name";

async function startLiveScratch(): Promise<LiveScratch> {
  const { dir } = copyTemplate(inject("scratchD1Template"));
  const statements: string[] = [];
  const proxy = await startProxy(dir);
  const database = proxy.env.DB;
  useD1Binding(recordStatements(database, statements));
  const client = createPrismaClient();
  await client.$queryRaw`SELECT 1`;
  const { results } = await database.prepare(RESET_TABLE_QUERY).all();

  return {
    client,
    statements,
    database,
    tables: z
      .array(TableNameSchema)
      .parse(results)
      .map(({ name }) => name),
    dispose: async () => {
      await client.$disconnect();
      await proxy.dispose();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

async function emptyTables(scratch: LiveScratch): Promise<void> {
  await scratch.database.batch([
    scratch.database.prepare("PRAGMA defer_foreign_keys = on"),
    ...scratch.tables.map((name) => scratch.database.prepare(`DELETE FROM "${name}"`)),
  ]);
  scratch.statements.length = 0;
}

export function useScratchPrisma(): ScratchPrisma {
  let live: LiveScratch | null = null;

  const current = (): LiveScratch => {
    if (live === null) {
      throw new Error("useScratchPrisma: the scratch D1 is only open inside a test");
    }

    return live;
  };

  beforeAll(async () => {
    live = await startLiveScratch();
  }, SCRATCH_START_TIMEOUT_MS);

  beforeEach(async () => {
    await emptyTables(current());
  });

  afterAll(async () => {
    const scratch = live;
    live = null;

    if (scratch !== null) {
      await scratch.dispose();
    }
  });

  return {
    get client() {
      return current().client;
    },
    get statements() {
      return current().statements;
    },
    resetStatements: () => {
      current().statements.length = 0;
    },
  };
}

export function insertRow(db: DatabaseSync, table: string, values: SqlRow): void {
  const columns = Object.keys(values);
  const names = columns.map((name) => `"${name}"`).join(", ");
  const placeholders = columns.map(() => "?").join(", ");

  db.prepare(`INSERT INTO "${table}" (${names}) VALUES (${placeholders})`).run(
    ...Object.values(values),
  );
}

export function selectRows(db: DatabaseSync, sql: string, ...params: SqlValue[]): SqlRow[] {
  return z.array(SqlRowSchema).parse(db.prepare(sql).all(...params));
}

export function snapshotTables(db: DatabaseSync): TableSnapshot {
  const tables = z
    .array(TableNameSchema)
    .parse(
      db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite\\_%' " +
            "ESCAPE '\\' AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\' ORDER BY name",
        )
        .all(),
    );

  return Object.fromEntries(
    tables.map(({ name }) => [name, selectRows(db, `SELECT * FROM "${name}" ORDER BY rowid`)]),
  );
}

export function integrityProblems(db: DatabaseSync): unknown[] {
  return [
    ...db.prepare("PRAGMA foreign_key_check").all(),
    ...db
      .prepare("PRAGMA integrity_check")
      .all()
      .filter((row) => JSON.stringify(row) !== JSON.stringify({ integrity_check: "ok" })),
  ];
}
