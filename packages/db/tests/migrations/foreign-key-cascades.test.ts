import type { PrismaClient } from "@prisma/client";
import type { DatabaseSync } from "node:sqlite";
import { describe, expect, it, vi } from "vitest";
import { selectRows, sharedScratchD1Template, type SqlRow } from "../helpers/scratch-d1.js";
import { type ForeignKey, readSchema, type Schema, seedGraph } from "./schema-graph.js";

const CASCADE_TIMEOUT_MS = 60_000;
const SHARED_TABLES = [
  "company",
  "person",
  "provider_usage",
  "query_signal",
  "signal",
  "signal_query",
];

interface Outcome {
  refused: boolean;
  removed: string[];
  nulled: string[];
}

type Rows = Map<string, Map<number, SqlRow>>;

function snapshot(db: DatabaseSync, schema: Schema): Rows {
  return new Map(
    schema.tables.map((table) => [
      table,
      new Map(
        selectRows(db, `SELECT rowid AS "__rowid", * FROM "${table}"`).map((row) => [
          Number(row.__rowid),
          row,
        ]),
      ),
    ]),
  );
}

function cloneRows(rows: Rows): Rows {
  return new Map(
    [...rows].map(([table, byId]) => [
      table,
      new Map([...byId].map(([id, row]) => [id, { ...row }])),
    ]),
  );
}

function references(key: ForeignKey, child: SqlRow, parent: SqlRow): boolean {
  return key.from.every(
    (column, index) => child[column] !== null && child[column] === parent[key.to[index] ?? ""],
  );
}

function predictDelete(schema: Schema, before: Rows, table: string, rowid: number): Rows | null {
  const rows = cloneRows(before);
  const queue: [string, number][] = [[table, rowid]];
  const deferred: [ForeignKey, string, number][] = [];

  for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
    const [parentTable, parentId] = next;
    const parent = rows.get(parentTable)?.get(parentId);

    if (parent === undefined) {
      continue;
    }

    rows.get(parentTable)?.delete(parentId);

    for (const key of schema.keys.filter((key) => key.parent === parentTable)) {
      for (const [childId, child] of rows.get(key.child) ?? []) {
        if (!references(key, child, parent)) {
          continue;
        }

        if (key.onDelete === "CASCADE") {
          queue.push([key.child, childId]);
        } else if (key.onDelete === "SET NULL") {
          const columns = schema.columns.get(key.child) ?? [];

          if (key.from.some((name) => columns.find((column) => column.name === name)?.notnull)) {
            return null;
          }

          for (const column of key.from) {
            child[column] = null;
          }
        } else {
          deferred.push([key, key.child, childId]);
        }
      }
    }
  }

  const dangling = deferred.some(([key, childTable, childId]) => {
    const child = rows.get(childTable)?.get(childId);
    return child !== undefined && key.from.every((column) => child[column] !== null);
  });

  return dangling ? null : rows;
}

function outcomeOf(
  before: Rows,
  after: Rows | null,
  graph: ReadonlyMap<string, number>,
  target: string,
): Outcome {
  if (after === null) {
    return { refused: true, removed: [], nulled: [] };
  }

  const removed: string[] = [];
  const nulled: string[] = [];

  for (const [table, rowid] of graph) {
    const was = before.get(table)?.get(rowid);
    const now = after.get(table)?.get(rowid);

    if (now === undefined) {
      if (table !== target) {
        removed.push(table);
      }
    } else if (was !== undefined) {
      nulled.push(
        ...Object.keys(was)
          .filter((column) => was[column] !== null && now[column] === null)
          .map((column) => `${table}.${column}`),
      );
    }
  }

  return { refused: false, removed: removed.toSorted(), nulled: nulled.toSorted() };
}

async function deleteOnD1(client: PrismaClient, table: string, rowid: number): Promise<boolean> {
  try {
    await client.$executeRawUnsafe(`DELETE FROM "${table}" WHERE rowid = ?`, rowid);
    return false;
  } catch (error) {
    if (String(error).includes("FOREIGN KEY constraint failed")) {
      return true;
    }

    throw error;
  }
}

describe("foreign key actions on D1", () => {
  it(
    "deletes, nulls or refuses exactly as each table's ON DELETE says",
    async () => {
      const scratch = sharedScratchD1Template().open();

      try {
        const schema = scratch.read(readSchema);
        const parents = [...new Set(schema.keys.map((key) => key.parent))].toSorted();
        const graphs = new Map(
          scratch.read((db) =>
            parents.map((parent) => [parent, seedGraph(db, schema, `g_${parent}`).rowids] as const),
          ),
        );
        const before = scratch.read((db) => snapshot(db, schema));

        const adapterLog = vi.spyOn(console, "error").mockImplementation(() => undefined);
        const refusedOnD1 = await scratch
          .connect(async (client) => {
            const refused = new Set<string>();

            for (const [parent, graph] of graphs) {
              if (await deleteOnD1(client, parent, graph.get(parent) ?? -1)) {
                refused.add(parent);
              }
            }

            return refused;
          })
          .then(({ result }) => result)
          .finally(() => adapterLog.mockRestore());
        const after = scratch.read((db) => snapshot(db, schema));
        const orphans = scratch.read((db) => db.prepare("PRAGMA foreign_key_check").all());

        const actual = Object.fromEntries(
          [...graphs].map(([parent, graph]) => [
            parent,
            outcomeOf(before, refusedOnD1.has(parent) ? null : after, graph, parent),
          ]),
        );
        const predicted = Object.fromEntries(
          [...graphs].map(([parent, graph]) => [
            parent,
            outcomeOf(
              before,
              predictDelete(schema, before, parent, graph.get(parent) ?? -1),
              graph,
              parent,
            ),
          ]),
        );

        expect(actual).toEqual(predicted);
        expect(orphans).toEqual([]);
        expect(
          Object.entries(actual)
            .filter(([, outcome]) => outcome.refused)
            .map(([parent]) => parent),
        ).toEqual([]);
        expect(actual.organization?.removed).toEqual(
          expect.arrayContaining([
            "lead",
            "lead_event",
            "message_template",
            "organization_invite",
            "organization_member",
            "organization_subscription",
            "product",
            "product_query",
            "signal_grade",
          ]),
        );
        expect(
          actual.organization?.removed.filter((table) => SHARED_TABLES.includes(table)),
        ).toEqual([]);
        expect(actual.organization?.nulled).toContain("provider_usage.productId");
        expect(actual.user?.removed).toEqual(
          expect.arrayContaining([
            "account",
            "oauth_access_token",
            "oauth_consent",
            "oauth_refresh_token",
            "session",
          ]),
        );
        expect(actual.session?.removed).toEqual([]);
        expect(actual.session?.nulled).toEqual([
          "oauth_access_token.sessionId",
          "oauth_refresh_token.sessionId",
        ]);
      } finally {
        scratch.remove();
      }
    },
    CASCADE_TIMEOUT_MS,
  );
});
