import { createPrismaClient, useD1Binding, type PrismaClient } from "@automark/db";
import type { D1Database } from "@cloudflare/workers-types";
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { inject } from "vitest";
import { getPlatformProxy } from "wrangler";

const D1_DIR = "d1";
const OBJECT_DIR = path.join(D1_DIR, "miniflare-D1DatabaseObject");

const WRANGLER_CONFIG = {
  name: "automark-auth-scratch-d1",
  compatibility_date: "2026-08-04",
  d1_databases: [{ binding: "DB", database_name: "scratch", database_id: "scratch" }],
};

interface ScratchEnv {
  DB: D1Database;
}

export interface ScratchDatabase {
  prisma: PrismaClient;
  dispose(): Promise<void>;
}

export interface ScratchTemplate {
  dir: string;
}

declare module "vitest" {
  export interface ProvidedContext {
    authScratchD1Template: ScratchTemplate;
  }
}

function migrationsDir(): string {
  const dbEntry = createRequire(import.meta.url).resolve("@automark/db");
  return path.join(path.dirname(dbEntry), "..", "migrations");
}

function applyMigrations(file: string): void {
  const dir = migrationsDir();
  const db = new DatabaseSync(file);

  try {
    for (const name of readdirSync(dir)
      .filter((it) => it.endsWith(".sql"))
      .sort()) {
      db.exec(readFileSync(path.join(dir, name), "utf8"));
    }
  } finally {
    db.close();
  }
}

function scratchDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "automark-auth-d1-"));
  writeFileSync(path.join(dir, "wrangler.jsonc"), JSON.stringify(WRANGLER_CONFIG));
  return dir;
}

function startProxy(dir: string) {
  return getPlatformProxy<ScratchEnv>({
    configPath: path.join(dir, "wrangler.jsonc"),
    persist: { path: dir },
  });
}

export async function buildScratchTemplate(): Promise<ScratchTemplate> {
  const dir = scratchDir();
  const bootstrap = await startProxy(dir);

  try {
    await bootstrap.env.DB.prepare("SELECT 1").first();
  } finally {
    await bootstrap.dispose();
  }

  const fileName = readdirSync(path.join(dir, OBJECT_DIR)).find(
    (name) => name.endsWith(".sqlite") && name !== "metadata.sqlite",
  );

  if (fileName === undefined) {
    throw new Error("Miniflare created no D1 database file");
  }

  applyMigrations(path.join(dir, OBJECT_DIR, fileName));
  return { dir };
}

export async function openScratchDatabase(): Promise<ScratchDatabase> {
  const template = inject("authScratchD1Template");
  const dir = scratchDir();
  cpSync(path.join(template.dir, D1_DIR), path.join(dir, D1_DIR), { recursive: true });

  const proxy = await startProxy(dir);
  useD1Binding(proxy.env.DB);
  const prisma = createPrismaClient();

  return {
    prisma,
    dispose: async () => {
      await prisma.$disconnect();
      await proxy.dispose();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
