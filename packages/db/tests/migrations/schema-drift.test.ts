import { execFileSync } from "node:child_process";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import * as z from "zod";
import { sharedScratchD1Template } from "../helpers/scratch-d1.js";

const PACKAGE_DIR = fileURLToPath(new URL("../../", import.meta.url));
const PRISMA_DIFF_TIMEOUT_MS = 60_000;

const APPROVED_DRIFT: Record<string, string> = {
  "trigger team_owner_membership": "makes the creator the owner on insert",
};

const NameSchema = z.object({ name: z.string() });
const ColumnSchema = z.object({
  name: z.string(),
  type: z.string(),
  notnull: z.number(),
  dflt_value: z.string().nullable(),
  pk: z.number(),
});
const ForeignKeySchema = z.object({
  table: z.string(),
  from: z.string(),
  to: z.string(),
  on_update: z.string(),
  on_delete: z.string(),
});
const SqlObjectSchema = z.object({ name: z.string(), sql: z.string() });

function prismaSchemaSql(): string {
  const script = execFileSync(
    path.join(PACKAGE_DIR, "node_modules", ".bin", "prisma"),
    [
      "migrate",
      "diff",
      "--config=prisma/prisma.config.ts",
      "--from-empty",
      "--to-schema",
      "prisma/schema",
      "--script",
    ],
    { cwd: PACKAGE_DIR, encoding: "utf8" },
  );

  return script.replaceAll(/DEFAULT (\{\}|\[\])/g, "DEFAULT '$1'");
}

function rows<T>(db: DatabaseSync, schema: z.ZodType<T>, sql: string): T[] {
  return z.array(schema).parse(db.prepare(sql).all());
}

function normalizeSql(sql: string): string {
  return sql.replaceAll(/\s+/g, " ").trim();
}

function describeSchema(db: DatabaseSync): Map<string, string> {
  const shape = new Map<string, string>();
  const tables = rows(
    db,
    NameSchema,
    `SELECT name FROM sqlite_master WHERE type = 'table'
       AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name <> 'd1_migrations'`,
  );

  for (const { name: table } of tables) {
    shape.set(`table ${table}`, "exists");

    for (const column of rows(db, ColumnSchema, `PRAGMA table_xinfo("${table}")`)) {
      shape.set(
        `column ${table}.${column.name}`,
        `${column.type} notnull=${column.notnull} default=${column.dflt_value} pk=${column.pk}`,
      );
    }

    for (const key of rows(db, ForeignKeySchema, `PRAGMA foreign_key_list("${table}")`)) {
      shape.set(
        `foreign key ${table}.${key.from}`,
        `${key.table}.${key.to} on update ${key.on_update} on delete ${key.on_delete}`,
      );
    }
  }

  for (const type of ["index", "trigger"]) {
    for (const object of rows(
      db,
      SqlObjectSchema,
      `SELECT name, sql FROM sqlite_master WHERE type = '${type}' AND sql IS NOT NULL`,
    )) {
      shape.set(`${type} ${object.name}`, normalizeSql(object.sql));
    }
  }

  return shape;
}

function migratedSchema(): Map<string, string> {
  const scratch = sharedScratchD1Template().open();

  try {
    return scratch.read(describeSchema);
  } finally {
    scratch.remove();
  }
}

function prismaSchema(): Map<string, string> {
  const db = new DatabaseSync(":memory:");

  try {
    db.exec(prismaSchemaSql());
    return describeSchema(db);
  } finally {
    db.close();
  }
}

describe("migrations/ vs prisma/schema", () => {
  it(
    "builds the schema Prisma models, apart from the approved hand-written SQL",
    () => {
      const migrations = migratedSchema();
      const prisma = prismaSchema();
      const drift = [...new Set([...migrations.keys(), ...prisma.keys()])]
        .filter((key) => migrations.get(key) !== prisma.get(key))
        .toSorted();

      expect(drift).toEqual(Object.keys(APPROVED_DRIFT).toSorted());
      expect(prisma.size).toBeGreaterThan(50);
    },
    PRISMA_DIFF_TIMEOUT_MS,
  );
});
