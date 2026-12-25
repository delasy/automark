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
  type TableSnapshot,
} from "../helpers/scratch-d1.js";
import { readSchema, type Schema, seedGraph } from "./schema-graph.js";
import { describeSchema } from "./schema-shape.js";

const MIGRATIONS_DIR = fileURLToPath(new URL("../../migrations/", import.meta.url));
const MIGRATION = "0007_organization_tables.sql";
const NOW = "2026-03-01T00:00:00.000+00:00";

const OWNED_TABLES = [
  "billing_address",
  "lead",
  "lead_event",
  "message_template",
  "organization",
  "organization_invite",
  "organization_member",
  "organization_subscription",
  "paddle_address",
  "product",
  "product_query",
  "signal_grade",
];

let db: DatabaseSync;

function runMigration(name: string): void {
  db.exec(readFileSync(path.join(MIGRATIONS_DIR, name), "utf8"));
}

function renamed(name: string): string {
  return name.replaceAll("team", "organization").replaceAll("Team", "Organization");
}

function underNewNames(tables: TableSnapshot): TableSnapshot {
  return Object.fromEntries(
    Object.entries(tables).map(([table, rows]) => [
      renamed(table),
      rows.map((row) =>
        Object.fromEntries(Object.entries(row).map(([column, value]) => [renamed(column), value])),
      ),
    ]),
  );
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

function seedTwoGraphs(): void {
  const schema = withValueInEveryColumn(readSchema(db));

  for (const graph of ["first", "second"]) {
    seedGraph(db, schema, graph, { team: { createdByUserId: null } });
  }

  db.exec('UPDATE "team" SET "createdByUserId" = "id"');
}

function seedProductWithRows(productId: string): void {
  const id = `${productId}-row`;
  const owner = { id, teamId: "team", productId };

  insertRow(db, "product", {
    id: productId,
    teamId: "team",
    url: `https://${productId}.example`,
    name: productId,
    competitors: "[]",
    painPoints: "[]",
    exclusions: "[]",
    updatedAt: NOW,
  });
  insertRow(db, "signal_query", {
    id,
    fingerprint: id,
    source: "linkedin",
    kind: "asking",
    spec: JSON.stringify({ type: "phrase", phrase: productId }),
    intervalMinutes: 180,
    nextRunAt: NOW,
    updatedAt: NOW,
  });
  insertRow(db, "product_query", { ...owner, queryId: id, updatedAt: NOW });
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
  it("keeps every row and value of every table", () => {
    seedTwoGraphs();
    const before = snapshotTables(db);

    runMigration(MIGRATION);

    expect(Object.values(before).filter((rows) => rows.length !== 2)).toEqual([]);
    expect(snapshotTables(db)).toEqual(underNewNames(before));
    expect(integrityProblems(db)).toEqual([]);
  });

  it("keeps both products of one organization, each with everything that belongs to it", () => {
    insertRow(db, "team", { id: "team", name: "team", slug: "acme", updatedAt: NOW });
    seedProductWithRows("ledger");
    seedProductWithRows("planner");
    const before = snapshotTables(db);

    runMigration(MIGRATION);

    expect(snapshotTables(db)).toEqual(underNewNames(before));
    expect(
      selectRows(
        db,
        `SELECT "product"."id", "product_query"."id" AS "search", "signal_grade"."id" AS "grade",
           "lead"."id" AS "lead", "lead_event"."id" AS "event",
           "message_template"."id" AS "template", "provider_usage"."id" AS "usage"
         FROM "organization"
         JOIN "product" ON "product"."organizationId" = "organization"."id"
         JOIN "product_query" ON "product_query"."productId" = "product"."id"
         JOIN "signal_grade" ON "signal_grade"."productId" = "product"."id"
         JOIN "lead" ON "lead"."productId" = "product"."id"
         JOIN "lead_event" ON "lead_event"."leadId" = "lead"."id"
         JOIN "message_template" ON "message_template"."productId" = "product"."id"
         JOIN "provider_usage" ON "provider_usage"."productId" = "product"."id"
         ORDER BY "product"."id"`,
      ),
    ).toEqual(
      ["ledger", "planner"].map((id) => ({
        id,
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

  it("changes only the names of tables, columns, foreign keys, indexes and the trigger", () => {
    const before = describeSchema(db);

    runMigration(MIGRATION);

    expect(Object.fromEntries(describeSchema(db))).toEqual(
      Object.fromEntries([...before].map(([name, shape]) => [renamed(name), renamed(shape)])),
    );
  });

  it("stores the plan as organization and changes nothing else in those rows", () => {
    const stored = (plan: string | null) => (plan === "team" ? "organization" : plan);
    const plans = ["team", "solo", "business", "enterprise", null];

    for (const [index, plan] of plans.entries()) {
      const id = `o_${String(index)}`;

      insertRow(db, "team", { id, name: id, slug: id, onboardingPlan: plan, updatedAt: NOW });
      insertRow(db, "team_subscription", {
        id,
        teamId: id,
        plan: plan ?? "solo",
        pendingPlan: plan,
        paddleSubscriptionId: id,
        status: "active",
        updatedAt: NOW,
      });
    }

    const { organization, organization_subscription, ...others } = underNewNames(
      snapshotTables(db),
    );

    runMigration(MIGRATION);

    expect(snapshotTables(db)).toEqual({
      ...others,
      organization: organization?.map((row, index) => ({
        ...row,
        onboardingPlan: stored(plans[index] ?? null),
      })),
      organization_subscription: organization_subscription?.map((row, index) => ({
        ...row,
        plan: stored(plans[index] ?? "solo"),
        pendingPlan: stored(plans[index] ?? null),
      })),
    });
  });

  it("still deletes what belongs to a deleted organization and only clears the links to it", () => {
    seedTwoGraphs();
    runMigration(MIGRATION);
    const { provider_usage: usage = [], user: users = [], ...others } = snapshotTables(db);

    db.exec(`DELETE FROM "organization" WHERE "id" = 'team.id.first'`);

    expect(snapshotTables(db)).toEqual({
      ...Object.fromEntries(
        Object.entries(others).map(([table, rows]) => [
          table,
          OWNED_TABLES.includes(table) ? rows.slice(1) : rows,
        ]),
      ),
      provider_usage: [{ ...usage[0], productId: null }, usage[1]],
      user: [{ ...users[0], lastOrganizationId: null }, users[1]],
    });
    expect(integrityProblems(db)).toEqual([]);
  });

  it("still makes the creator of an organization its owner", () => {
    runMigration(MIGRATION);
    insertRow(db, "user", { id: "ada", name: "Ada", email: "ada@acme.example", updatedAt: NOW });

    for (const [id, createdByUserId] of [
      ["created", "ada"],
      ["imported", null],
    ] as const) {
      insertRow(db, "organization", { id, name: id, slug: id, createdByUserId, updatedAt: NOW });
    }

    expect(
      selectRows(db, 'SELECT "organizationId", "userId", "role" FROM "organization_member"'),
    ).toEqual([{ organizationId: "created", userId: "ada", role: "owner" }]);
  });
});
