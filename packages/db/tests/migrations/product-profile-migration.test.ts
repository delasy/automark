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
const MIGRATION = "0006_product_profile.sql";
const NOW = "2026-03-01T00:00:00.000+00:00";

const NEW_COLUMNS: Record<string, SqlRow> = {
  lead: { rejectionCode: null, targetMismatch: null },
  message_template: { fixedText: null },
  person: { companyId: null },
  product: {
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
  team: { logoKey: null, previewUsedAt: null },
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

function migrate() {
  const before = snapshotTables(db);
  runMigration(MIGRATION);
  const after = snapshotTables(db);
  const isOld = (table: string, column: string) => column in (before[table]?.[0] ?? {});

  return {
    before,
    kept: columnsOf(after, isOld),
    added: columnsOf(after, (table, column) => !isOld(table, column)),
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

function seedProduct(id: string): void {
  insertRow(db, "product", {
    id,
    teamId: "team",
    url: `https://${id}.example`,
    name: id,
    competitors: "[]",
    painPoints: "[]",
    exclusions: "[]",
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

function seedSubscription(productId: string, queryId: string, droppedAt: string | null = null) {
  insertRow(db, "product_query", {
    id: queryId,
    teamId: "team",
    productId,
    queryId,
    droppedAt,
    updatedAt: NOW,
  });
}

function seedProductWithRows(productId: string): void {
  const id = `${productId}-row`;
  const owner = { id, teamId: "team", productId };

  seedProduct(productId);
  seedSearch(id, { type: "phrase", phrase: productId });
  seedSubscription(productId, id);
  insertRow(db, "signal", {
    id,
    source: "linkedin",
    externalId: id,
    kind: "asking",
    url: `https://forum.example/${id}`,
    text: "Clients pay late",
    postedAt: NOW,
  });
  insertRow(db, "lead", {
    ...owner,
    personKey: id,
    topSignalId: id,
    topScore: 80,
    messages: "{}",
    updatedAt: NOW,
  });
  insertRow(db, "signal_grade", { ...owner, signalId: id, queryId: id, leadId: id, score: 80 });
  insertRow(db, "lead_event", { id, teamId: "team", leadId: id, type: "created" });
  insertRow(db, "message_template", {
    ...owner,
    channel: "reply",
    text: "Hi {signal}",
    updatedAt: NOW,
  });
  insertRow(db, "provider_usage", {
    id,
    productId,
    queryId: id,
    provider: "openrouter",
    operation: "profile.write",
    units: 900,
    costMicros: 2000,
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

    const { added, before, kept } = migrate();

    expect(Object.values(before).filter((rows) => rows.length < 2)).toEqual([]);
    expect(kept).toEqual({ ...before, company: [] });
    expect(added).toEqual({
      ...Object.fromEntries(Object.keys(before).map((table) => [table, [{}, {}]])),
      ...Object.fromEntries(
        Object.entries(NEW_COLUMNS).map(([table, defaults]) => [table, [defaults, defaults]]),
      ),
      company: [],
    });
    expect(integrityProblems(db)).toEqual([]);
  });

  it("keeps both products of one team, each with everything that belongs to it", () => {
    seedTeam();
    seedProductWithRows("ledger");
    seedProductWithRows("planner");

    const { before, kept } = migrate();

    expect(kept).toEqual({ ...before, company: [] });
    expect(
      selectRows(
        db,
        `SELECT "product"."id", "product"."url", "product_query"."id" AS "search",
           "signal_grade"."id" AS "grade", "lead"."id" AS "lead", "lead_event"."id" AS "event",
           "message_template"."id" AS "template", "provider_usage"."id" AS "usage"
         FROM "product"
         JOIN "product_query" ON "product_query"."productId" = "product"."id"
         JOIN "signal_grade" ON "signal_grade"."productId" = "product"."id"
         JOIN "lead" ON "lead"."productId" = "product"."id"
         JOIN "lead_event" ON "lead_event"."leadId" = "lead"."id"
         JOIN "message_template" ON "message_template"."productId" = "product"."id"
         JOIN "provider_usage" ON "provider_usage"."productId" = "product"."id"
         WHERE "product"."teamId" = 'team' ORDER BY "product"."id"`,
      ),
    ).toEqual(
      ["ledger", "planner"].map((id) => ({
        id,
        url: `https://${id}.example`,
        search: `${id}-row`,
        grade: `${id}-row`,
        lead: `${id}-row`,
        event: `${id}-row`,
        template: `${id}-row`,
        usage: `${id}-row`,
      })),
    );
    expect(integrityProblems(db)).toEqual([]);
  });

  it("tells every search about a competitor from a phrase, also a dropped one", () => {
    const spec = {
      type: "competitor",
      domain: "rival.example",
      linkedinUrl: "https://linkedin.com/company/rival",
    };
    seedTeam();
    seedProduct("product");
    seedSearch("phrase", { type: "phrase", phrase: "competitor" });
    seedSearch("competitor", spec);
    seedSearch("followers", { type: "followers", domain: "rival.example", xHandle: "rival" });
    seedSearch("dropped", { ...spec, domain: "other.example" });

    for (const queryId of ["phrase", "competitor", "followers", "dropped"]) {
      seedSubscription("product", queryId, queryId === "dropped" ? NOW : null);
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
    seedProduct("first");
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

    expect(selectRows(db, 'SELECT "id", "url" FROM "product" ORDER BY "id"')).toEqual([
      { id: "first", url: "https://first.example" },
      { id: "product", url: "https://acme.example" },
    ]);
    expect(selectRows(db, 'SELECT "productId", "origin" FROM "product_query"')).toEqual([
      { productId: "product", origin: "planned" },
    ]);
    expect(integrityProblems(db)).toEqual([]);
  });
});
