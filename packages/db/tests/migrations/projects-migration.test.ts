import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  insertRow,
  integrityProblems,
  selectRows,
  snapshotTables,
  type SqlRow,
  type TableSnapshot,
} from "../helpers/scratch-d1.js";
import { readSchema, type Schema, seedGraph } from "./schema-graph.js";

const MIGRATIONS_DIR = fileURLToPath(new URL("../../migrations/", import.meta.url));
const MIGRATION = "0006_projects.sql";
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const NOW = "2026-03-01T00:00:00.000+00:00";

const NEW_COLUMNS: Record<string, SqlRow> = {
  lead: { rejectionCode: null, targetMismatch: null },
  message_template: { fixedText: null },
  person: { companyId: null },
  product: {
    logoKey: null,
    industry: null,
    keyFeatures: "[]",
    socialProof: "[]",
    campaignGoal: null,
    tone: null,
    targetTitles: "[]",
    targetIndustries: "[]",
    targetLocations: "[]",
    targetCompanyTypes: "[]",
    targetCompanySizes: "[]",
    keywords: "[]",
    keywordSuggestions: "[]",
    trackedEvents: null,
    ownAccounts: "{}",
    messageMode: "ai",
    onboardingStep: null,
    previewEndsAt: null,
  },
  product_query: { origin: "planned" },
  team: { previewUsedAt: null },
  user: { lastProductId: null },
};

let db: DatabaseSync;

function runMigration(name: string): void {
  db.exec(readFileSync(path.join(MIGRATIONS_DIR, name), "utf8"));
}

function withValueInEveryColumn(schema: Schema): Schema {
  return {
    ...schema,
    columns: new Map(
      [...schema.columns].map(([table, columns]) => [
        table,
        columns.map((column) => ({ ...column, notnull: true })),
      ]),
    ),
  };
}

function columnsOf(rows: TableSnapshot, wanted: (table: string, column: string) => boolean) {
  return Object.fromEntries(
    Object.entries(rows).map(([table, tableRows]) => [
      table,
      tableRows.map((row) =>
        Object.fromEntries(Object.entries(row).filter(([column]) => wanted(table, column))),
      ),
    ]),
  );
}

function seedTeam(): void {
  insertRow(db, "team", { id: "team", name: "Acme", slug: "acme", updatedAt: NOW });
}

function seedProduct(id: string, name: string, createdAt = NOW): void {
  insertRow(db, "product", {
    id,
    teamId: "team",
    url: "https://acme.example",
    name,
    competitors: "[]",
    painPoints: "[]",
    exclusions: "[]",
    createdAt,
    updatedAt: NOW,
  });
}

function seedSearch(id: string, spec: Record<string, string>): void {
  insertRow(db, "signal_query", {
    id,
    fingerprint: id,
    source: "linkedin",
    kind: "asking",
    spec: JSON.stringify(spec),
    intervalMinutes: 180,
    nextRunAt: NOW,
    updatedAt: NOW,
  });
}

beforeEach(() => {
  db = new DatabaseSync(":memory:", { enableForeignKeyConstraints: true });

  for (const name of readdirSync(MIGRATIONS_DIR).toSorted()) {
    if (name < MIGRATION) {
      runMigration(name);
    }
  }
});

afterEach(() => {
  db.close();
});

describe(MIGRATION, () => {
  it("keeps every row and value, and gives the new columns their defaults", () => {
    const schema = withValueInEveryColumn(readSchema(db));

    for (const graph of ["first", "second"]) {
      seedGraph(db, schema, graph, { team: { createdByUserId: null } });
    }

    const before = snapshotTables(db);
    const isOld = (table: string, column: string) => column in (before[table]?.[0] ?? {});
    expect(Object.values(before).filter((rows) => rows.length < 2)).toEqual([]);

    runMigration(MIGRATION);

    const after = snapshotTables(db);
    const added = columnsOf(after, (table, column) => !isOld(table, column) && column !== "slug");
    expect(columnsOf(after, isOld)).toEqual({ ...before, company: [] });
    expect(added).toEqual({
      ...Object.fromEntries(Object.keys(before).map((table) => [table, [{}, {}]])),
      ...Object.fromEntries(
        Object.entries(NEW_COLUMNS).map(([table, defaults]) => [table, [defaults, defaults]]),
      ),
      company: [],
    });
    expect(integrityProblems(db)).toEqual([]);
  });

  it("gives every product a valid slug of its own", () => {
    const long = "Long ".repeat(16);
    const expected = {
      "10000000-aaaa-4000-8000-000000000000": ["Zebra", "zebra"],
      "20000000-aaaa-4000-8000-000000000000": [" Night Owl v2.0 (beta)", "night-owl-v2-0-beta"],
      "30000000-aaaa-4000-8000-000000000000": ["Caf\u00E9 Noir", "caf-noir"],
      "40000000-aaaa-4000-8000-000000000000": ["\u65E5\u672C\u8A9E", "project-40000000"],
      "50000000-aaaa-4000-8000-000000000000": ["X", "project-50000000"],
      "60000000-aaaa-4000-8000-000000000000": [long, `${"long-".repeat(9)}lon`],
      "70000000-aaaa-4000-8000-000000000000": [
        `${"a".repeat(47)} ${"b".repeat(32)}`,
        "a".repeat(47),
      ],
      "80000000-aaaa-4000-8000-000000000000": ["Projects", "project-80000000"],
      "90000000-aaaa-4000-8000-000000000000": ["Login", "project-90000000"],
      "a0000000-aaaa-4000-8000-000000000000": ["ACME!", "acme-a0000000"],
      "b0000000-aaaa-4000-8000-000000000000": [long, `${"long-".repeat(7)}long-b0000000`],
    } as const;
    seedTeam();

    for (const [id, [name]] of Object.entries(expected)) {
      seedProduct(id, name);
    }

    seedProduct("f0000000-aaaa-4000-8000-000000000000", "Acme", "2026-01-01T00:00:00.000+00:00");

    runMigration(MIGRATION);

    const stored = selectRows(db, 'SELECT "id", "slug" FROM "product"');
    expect(Object.fromEntries(stored.map(({ id, slug }) => [id, slug]))).toEqual({
      ...Object.fromEntries(Object.entries(expected).map(([id, [, slug]]) => [id, slug])),
      "f0000000-aaaa-4000-8000-000000000000": "acme",
    });
    const slugs = stored.map(({ slug }) => String(slug));
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(
      slugs.filter((slug) => !SLUG_PATTERN.test(slug) || slug.length < 3 || slug.length > 48),
    ).toEqual([]);
  });

  it("tells every search about a competitor from a phrase, also a dropped one", () => {
    const spec = {
      type: "competitor",
      domain: "rival.example",
      linkedinUrl: "https://linkedin.com/company/rival",
    };
    seedTeam();
    seedProduct("product", "Acme");
    seedSearch("phrase", { type: "phrase", phrase: "competitor" });
    seedSearch("competitor", spec);
    seedSearch("followers", { type: "followers", domain: "rival.example", xHandle: "rival" });
    seedSearch("dropped", { ...spec, domain: "other.example" });

    for (const queryId of ["phrase", "competitor", "followers", "dropped"]) {
      insertRow(db, "product_query", {
        id: queryId,
        teamId: "team",
        productId: "product",
        queryId,
        droppedAt: queryId === "dropped" ? NOW : null,
        updatedAt: NOW,
      });
    }

    runMigration(MIGRATION);

    expect(selectRows(db, 'SELECT "id", "origin" FROM "product_query" ORDER BY rowid')).toEqual([
      { id: "phrase", origin: "planned" },
      { id: "competitor", origin: "competitor" },
      { id: "followers", origin: "competitor" },
      { id: "dropped", origin: "competitor" },
    ]);
  });

  it("still takes a product and a search from code that does not know the new columns", () => {
    seedTeam();
    seedSearch("search", { type: "phrase", phrase: "late invoices" });

    runMigration(MIGRATION);
    db.prepare(
      `INSERT INTO "product" (
        "id", "teamId", "url", "name", "description", "competitors", "painPoints", "exclusions",
        "createdAt", "updatedAt"
      )
      SELECT ?, ?, ?, ?, ?, '[]', '[]', '[]', ?,
        ?
      WHERE (SELECT count(*) FROM "product" WHERE "teamId" = ?) < ?
      ON CONFLICT ("id") DO NOTHING`,
    ).run("product", "team", "https://acme.example", "Acme", null, NOW, NOW, "team", 10);
    db.prepare(
      `INSERT INTO "product_query" (
        "id", "teamId", "productId", "queryId", "subscribedAt", "createdAt", "updatedAt"
      )
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT ("productId", "queryId") DO UPDATE SET
        "droppedAt" = NULL,
        "subscribedAt" = excluded."subscribedAt",
        "updatedAt" = excluded."updatedAt"
      WHERE "product_query"."droppedAt" IS NOT NULL`,
    ).run("subscription", "team", "product", "search", NOW, NOW, NOW);

    expect(selectRows(db, 'SELECT "url", "slug" FROM "product"')).toEqual([
      { url: "https://acme.example", slug: null },
    ]);
    expect(selectRows(db, 'SELECT "productId", "origin" FROM "product_query"')).toEqual([
      { productId: "product", origin: "planned" },
    ]);
    expect(integrityProblems(db)).toEqual([]);
  });
});
