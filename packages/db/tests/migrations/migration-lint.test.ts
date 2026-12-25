import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import * as z from "zod";
import { seedMember, seedOrganization, seedUser } from "../helpers/d1-fixtures.js";
import { sharedScratchD1Template } from "../helpers/scratch-d1.js";

const D1_TIMEOUT_MS = 60_000;
const MIGRATIONS_DIR = fileURLToPath(new URL("../../migrations/", import.meta.url));
const MIGRATION_NAME = /^(\d{4})_[a-z0-9]+(?:_[a-z0-9]+)*\.sql$/;

const TableSchema = z.object({ name: z.string() });
const ForeignKeySchema = z.object({ table: z.string() });

interface Migration {
  name: string;
  sql: string;
}

function readMigrations(): Migration[] {
  return readdirSync(MIGRATIONS_DIR)
    .toSorted()
    .map((name) => ({ name, sql: readFileSync(path.join(MIGRATIONS_DIR, name), "utf8") }));
}

function droppedTables(sql: string): string[] {
  const code = sql.replaceAll(/--[^\n]*/g, "").replaceAll(/\/\*[\s\S]*?\*\//g, "");
  return [...code.matchAll(/\bDROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?["`]?(\w+)["`]?/gi)].map(
    (match) => match[1] ?? "",
  );
}

function tableNames(db: DatabaseSync): string[] {
  return z
    .array(TableSchema)
    .parse(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all())
    .map(({ name }) => name);
}

function referencingTables(db: DatabaseSync, target: string): string[] {
  return tableNames(db)
    .filter((name) => name.toLowerCase() !== target.toLowerCase())
    .filter((name) =>
      z
        .array(ForeignKeySchema)
        .parse(db.prepare(`PRAGMA foreign_key_list("${name}")`).all())
        .some((key) => key.table.toLowerCase() === target.toLowerCase()),
    )
    .toSorted();
}

function cascadeHazards(migrations: readonly Migration[]): string[] {
  const db = new DatabaseSync(":memory:");
  const hazards: string[] = [];

  try {
    for (const migration of migrations) {
      const targets = droppedTables(migration.sql);
      const dropped = new Set(targets.map((name) => name.toLowerCase()));
      const referenced = targets.map((target) => ({
        target,
        referencing: referencingTables(db, target),
      }));

      db.exec(migration.sql);

      const remaining = new Set(tableNames(db).map((name) => name.toLowerCase()));

      for (const { target, referencing } of referenced) {
        const children = referencing.filter(
          (name) => !dropped.has(name.toLowerCase()) || remaining.has(name.toLowerCase()),
        );

        if (children.length > 0) {
          hazards.push(`${migration.name} drops "${target}", referenced by ${children.join(", ")}`);
        }
      }
    }
  } finally {
    db.close();
  }

  return hazards;
}

describe("migrations/ naming", () => {
  const names = readMigrations().map((migration) => migration.name);

  it("names every file NNNN_snake_case.sql", () => {
    expect(names.filter((name) => !MIGRATION_NAME.test(name))).toEqual([]);
  });

  it("numbers migrations from 0001 without gaps or reused prefixes", () => {
    const prefixes = names.map((name) => name.slice(0, 4));

    expect(prefixes).toEqual(prefixes.map((_, index) => String(index + 1).padStart(4, "0")));
  });
});

describe("migrations/ cascade-delete guard", () => {
  it("never drops a table that another table references", () => {
    expect(cascadeHazards(readMigrations())).toEqual([]);
  });

  it(
    "rests on D1 running DROP TABLE as a DELETE that cascades into child rows",
    async () => {
      const scratch = sharedScratchD1Template().open();

      try {
        const { result } = await scratch.connect(async (client) => {
          await seedOrganization(client, "t_doomed");
          await seedUser(client, "u_member");
          await seedMember(client, "t_doomed", "u_member");
          await client.$executeRawUnsafe('DROP TABLE "organization"');
          return client.organizationMember.count();
        });

        expect(result).toBe(0);
      } finally {
        scratch.remove();
      }
    },
    D1_TIMEOUT_MS,
  );

  const base = {
    name: "0001_base.sql",
    sql: `CREATE TABLE "organization" ("id" TEXT PRIMARY KEY);
      CREATE TABLE "organization_invite" ("id" TEXT PRIMARY KEY, "organizationId" TEXT REFERENCES "organization" ("id") ON DELETE CASCADE);
      CREATE TABLE "note" ("id" TEXT PRIMARY KEY);
      CREATE TABLE "note_tag" ("noteId" TEXT REFERENCES "note" ("id"));`,
  };

  it("flags a rebuild that drops a referenced table, but not a child dropped for good", () => {
    const rebuild = {
      name: "0002_rebuild_organization.sql",
      sql: `-- DROP TABLE "organization_invite" in a comment is ignored
        CREATE TABLE "new_organization" ("id" TEXT PRIMARY KEY, "name" TEXT);
        INSERT INTO "new_organization" ("id") SELECT "id" FROM "organization";
        DROP TABLE "organization";
        ALTER TABLE "new_organization" RENAME TO "organization";
        DROP TABLE "note_tag";
        DROP TABLE IF EXISTS "note";`,
    };

    expect(cascadeHazards([base, rebuild])).toEqual([
      '0002_rebuild_organization.sql drops "organization", referenced by organization_invite',
    ]);
  });

  it("flags a migration that rebuilds a referenced table and its child alike", () => {
    const rebuildBoth = {
      name: "0002_rebuild_organization_and_invite.sql",
      sql: `CREATE TABLE "new_organization_invite" ("id" TEXT PRIMARY KEY, "organizationId" TEXT REFERENCES "organization" ("id") ON DELETE CASCADE, "name" TEXT);
        INSERT INTO "new_organization_invite" ("id", "organizationId") SELECT "id", "organizationId" FROM "organization_invite";
        DROP TABLE "organization_invite";
        ALTER TABLE "new_organization_invite" RENAME TO "organization_invite";
        CREATE TABLE "new_organization" ("id" TEXT PRIMARY KEY, "name" TEXT);
        INSERT INTO "new_organization" ("id") SELECT "id" FROM "organization";
        DROP TABLE "organization";
        ALTER TABLE "new_organization" RENAME TO "organization";`,
    };

    expect(cascadeHazards([base, rebuildBoth])).toEqual([
      '0002_rebuild_organization_and_invite.sql drops "organization", referenced by organization_invite',
    ]);
  });
});
