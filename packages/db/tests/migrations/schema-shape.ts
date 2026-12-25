import type { DatabaseSync } from "node:sqlite";
import * as z from "zod";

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

function rows<T>(db: DatabaseSync, schema: z.ZodType<T>, sql: string): T[] {
  return z.array(schema).parse(db.prepare(sql).all());
}

function normalizeSql(sql: string): string {
  return sql.replaceAll(/\s+/g, " ").trim();
}

export function describeSchema(db: DatabaseSync): Map<string, string> {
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
