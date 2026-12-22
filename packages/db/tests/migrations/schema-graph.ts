import type { DatabaseSync } from "node:sqlite";
import * as z from "zod";
import type { SqlRow, SqlValue } from "../helpers/scratch-d1.js";

const SEEDED_AT = "2026-01-01T00:00:00.000+00:00";
const SEEDED_INTEGER = 2;

const TableSchema = z.object({ name: z.string() });
const ColumnSchema = z.object({
  name: z.string(),
  type: z.string(),
  notnull: z.number(),
  pk: z.number(),
});
const ForeignKeyRowSchema = z.object({
  id: z.number(),
  table: z.string(),
  from: z.string(),
  to: z.string(),
  on_delete: z.string(),
});

export interface ForeignKey {
  child: string;
  parent: string;
  from: string[];
  to: string[];
  onDelete: string;
}

interface Column {
  name: string;
  type: string;
  notnull: boolean;
  primaryKey: boolean;
  rowid: boolean;
}

export interface Schema {
  tables: string[];
  columns: Map<string, Column[]>;
  keys: ForeignKey[];
  deferred: ForeignKey[];
}

export interface SeededGraph {
  rows: Map<string, SqlRow>;
  rowids: Map<string, number>;
}

export function readSchema(db: DatabaseSync): Schema {
  const names = z
    .array(TableSchema)
    .parse(
      db
        .prepare(
          `SELECT name FROM sqlite_master WHERE type = 'table'
             AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name <> 'd1_migrations'`,
        )
        .all(),
    )
    .map(({ name }) => name);
  const columns = new Map<string, Column[]>();
  const keys: ForeignKey[] = [];

  for (const table of names) {
    const info = z.array(ColumnSchema).parse(db.prepare(`PRAGMA table_info("${table}")`).all());
    const keyColumns = info.filter((column) => column.pk > 0);
    columns.set(
      table,
      info.map(({ name, type, notnull, pk }) => ({
        name,
        type,
        notnull: notnull === 1,
        primaryKey: pk > 0,
        rowid: pk > 0 && type === "INTEGER" && keyColumns.length === 1,
      })),
    );

    const grouped = Map.groupBy(
      z.array(ForeignKeyRowSchema).parse(db.prepare(`PRAGMA foreign_key_list("${table}")`).all()),
      (row) => row.id,
    );

    for (const group of grouped.values()) {
      keys.push({
        child: table,
        parent: group[0]?.table ?? "",
        from: group.map((row) => row.from),
        to: group.map((row) => row.to),
        onDelete: group[0]?.on_delete ?? "",
      });
    }
  }

  const { ordered, deferred } = parentsFirst(names, keys, columns);

  return { tables: ordered, columns, keys, deferred };
}

interface TableOrder {
  ordered: string[];
  deferred: ForeignKey[];
}

function reaches(keys: readonly ForeignKey[], from: string, to: string): boolean {
  const seen = new Set([from]);
  const queue = [from];

  for (let table = queue.shift(); table !== undefined; table = queue.shift()) {
    for (const key of keys.filter((candidate) => candidate.child === table)) {
      if (key.parent === to) {
        return true;
      }

      if (!seen.has(key.parent)) {
        seen.add(key.parent);
        queue.push(key.parent);
      }
    }
  }

  return false;
}

function isNullable(key: ForeignKey, columns: ReadonlyMap<string, Column[]>): boolean {
  const childColumns = columns.get(key.child) ?? [];

  return key.from.every(
    (name) => childColumns.find((column) => column.name === name)?.notnull === false,
  );
}

function keyName(key: ForeignKey): string {
  return `${key.child}.${key.from.join(",")}`;
}

function parentsFirst(
  tables: readonly string[],
  keys: readonly ForeignKey[],
  columns: ReadonlyMap<string, Column[]>,
): TableOrder {
  const ordered: string[] = [];
  const deferred: ForeignKey[] = [];
  const pending = new Set(tables);
  let ordering = keys.filter((key) => key.parent !== key.child);

  while (pending.size > 0) {
    const ready = [...pending].filter((table) =>
      ordering.every((key) => key.child !== table || !pending.has(key.parent)),
    );

    if (ready.length > 0) {
      for (const table of ready.toSorted()) {
        ordered.push(table);
        pending.delete(table);
      }

      continue;
    }

    const live = ordering.filter((key) => pending.has(key.child) && pending.has(key.parent));
    const breakable = live
      .filter((key) => isNullable(key, columns) && reaches(live, key.parent, key.child))
      .toSorted((left, right) => keyName(left).localeCompare(keyName(right)))[0];

    if (breakable === undefined) {
      throw new Error(`Foreign keys form a cycle through ${[...pending].join(", ")}`);
    }

    deferred.push(breakable);
    ordering = ordering.filter((key) => key !== breakable);
  }

  return { ordered, deferred };
}

function seededValue(column: Column, label: string): SqlValue {
  if (!column.notnull || column.rowid) {
    return null;
  }

  switch (column.type) {
    case "DATETIME":
      return SEEDED_AT;
    case "INTEGER":
    case "BIGINT":
      return SEEDED_INTEGER;
    case "BOOLEAN":
    case "REAL":
      return 0;
    case "JSONB":
      return "{}";
    default:
      return label;
  }
}

export function seedGraph(
  db: DatabaseSync,
  schema: Schema,
  graph: string,
  overrides: Readonly<Record<string, SqlRow>> = {},
): SeededGraph {
  const rows = new Map<string, SqlRow>();
  const rowids = new Map<string, number>();

  for (const table of schema.tables) {
    const values: SqlRow = {};

    for (const key of schema.keys.filter((key) => key.child === table)) {
      const parent = key.parent === table ? undefined : rows.get(key.parent);
      key.from.forEach((column, index) => {
        values[column] = parent?.[key.to[index] ?? ""] ?? null;
      });
    }

    for (const column of schema.columns.get(table) ?? []) {
      if (!(column.name in values)) {
        values[column.name] = seededValue(column, `${table}.${column.name}.${graph}`);
      }
    }

    Object.assign(values, overrides[table]);
    const names = Object.keys(values);
    const { lastInsertRowid } = db
      .prepare(
        `INSERT INTO "${table}" (${names.map((name) => `"${name}"`).join(", ")})
           VALUES (${names.map(() => "?").join(", ")})`,
      )
      .run(...Object.values(values));
    rows.set(table, values);
    rowids.set(table, Number(lastInsertRowid));
  }

  for (const key of schema.deferred) {
    backfill(db, key, rows, rowids);
  }

  return { rows, rowids };
}

function backfill(
  db: DatabaseSync,
  key: ForeignKey,
  rows: ReadonlyMap<string, SqlRow>,
  rowids: ReadonlyMap<string, number>,
): void {
  const child = rows.get(key.child);
  const parent = rows.get(key.parent);

  if (
    child === undefined ||
    parent === undefined ||
    key.from.some((name) => child[name] !== null)
  ) {
    return;
  }

  key.from.forEach((name, index) => {
    child[name] = parent[key.to[index] ?? ""] ?? null;
  });
  db.prepare(
    `UPDATE "${key.child}" SET ${key.from.map((name) => `"${name}" = ?`).join(", ")}
       WHERE rowid = ?`,
  ).run(...key.from.map((name) => child[name] ?? null), rowids.get(key.child) ?? -1);
}
