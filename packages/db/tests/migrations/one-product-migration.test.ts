import fc from "fast-check";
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

const MIGRATIONS_DIR = fileURLToPath(new URL("../../migrations/", import.meta.url));
const MIGRATION = "0008_one_product_per_organization.sql";
const NOW = "2026-03-01T00:00:00.000+00:00";
const VALID_SLUG = /^(?=.{3,48}$)[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MADE_UP_SLUG = /^org-[0-9a-f]{8}$/;
const VALID_NAME = /^(?!.*xn--)(?=.{4,80}$)[^\s<>.:/](?:[^<>.:/]*[^\s<>.:/])$/iu;

const reservedSlugs = [
  ...readFileSync(
    new URL("../../../shared/src/constants/organization.constant.ts", import.meta.url),
    "utf8",
  ).matchAll(/^ {2}"([a-z-]+)",$/gm),
].map(([, slug = ""]) => slug);

let db: DatabaseSync;

function runMigration(name: string): void {
  db.exec(readFileSync(path.join(MIGRATIONS_DIR, name), "utf8"));
}

function openDatabase(): DatabaseSync {
  const opened = new DatabaseSync(":memory:", { enableForeignKeyConstraints: true });

  for (const name of readdirSync(MIGRATIONS_DIR).toSorted()) {
    if (name < MIGRATION) {
      opened.exec(readFileSync(path.join(MIGRATIONS_DIR, name), "utf8"));
    }
  }

  return opened;
}

function seedOrganization(id: string, values: SqlRow = {}): void {
  insertRow(db, "organization", {
    id,
    name: `${id} & Co`,
    slug: id,
    createdAt: "2026-01-01 08:00:00",
    updatedAt: NOW,
    ...values,
  });
}

function seedProduct(id: string, organizationId: string, values: SqlRow = {}): void {
  insertRow(db, "product", {
    id,
    organizationId,
    url: `https://${id}.example`,
    name: id,
    competitors: "[]",
    painPoints: "[]",
    exclusions: "[]",
    createdAt: NOW,
    updatedAt: NOW,
    ...values,
  });
}

function seedUser(id: string): void {
  insertRow(db, "user", { id, name: id, email: `${id}@acme.example`, updatedAt: NOW });
}

function seedMember(organizationId: string, userId: string, role: string): void {
  const id = `${organizationId}-${userId}`;
  insertRow(db, "organization_member", { id, organizationId, userId, role, createdAt: NOW });
}

function seedAccount(organizationId: string): void {
  const id = `${organizationId}-row`;
  const row = { id, organizationId, updatedAt: NOW };

  insertRow(db, "organization_subscription", {
    ...row,
    plan: "organization",
    paddleSubscriptionId: id,
    status: "active",
  });
  insertRow(db, "billing_address", {
    ...row,
    name: "Acme",
    country: "DE",
    line1: "Street 1",
    city: "Berlin",
    postalCode: "10115",
  });
  insertRow(db, "paddle_address", { ...row, userId: "ada", paddleAddressId: id });
  insertRow(db, "organization_invite", {
    ...row,
    email: "new@acme.example",
    role: "member",
    token: id,
    invitedById: "ada",
    expiresAt: NOW,
  });
}

function seedProductRows(productId: string, organizationId: string): void {
  for (const id of [`${productId}-1`, `${productId}-2`]) {
    const owner = { id, organizationId, productId };

    insertRow(db, "signal_query", {
      id,
      fingerprint: id,
      source: "linkedin",
      kind: "asking",
      spec: JSON.stringify({ type: "phrase", phrase: id }),
      intervalMinutes: 180,
      nextRunAt: NOW,
      updatedAt: NOW,
    });
    insertRow(db, "product_query", { ...owner, queryId: id, leadCount: 1, updatedAt: NOW });
    insertRow(db, "signal", {
      id,
      source: "linkedin",
      externalId: id,
      kind: "asking",
      url: `https://forum.example/${id}`,
      text: "Clients pay late",
      postedAt: NOW,
    });
    insertRow(db, "query_signal", { id, queryId: id, signalId: id });
    insertRow(db, "lead", {
      ...owner,
      personKey: id,
      topSignalId: id,
      topScore: 80,
      messages: "{}",
      updatedAt: NOW,
    });
    insertRow(db, "signal_grade", { ...owner, signalId: id, queryId: id, leadId: id, score: 80 });
    insertRow(db, "lead_event", { id, organizationId, leadId: id, type: "created" });
    insertRow(db, "message_template", {
      ...owner,
      channel: id.endsWith("1") ? "reply" : "email",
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
}

function withRowsOfProductIn(
  before: TableSnapshot,
  owners: ReadonlyMap<string, string>,
): TableSnapshot {
  const newOwner = (row: SqlRow) => {
    const productId = String(row.productId ?? row.leadId ?? row.id).replace(/-[12]$/, "");
    return "organizationId" in row && owners.has(productId)
      ? { ...row, organizationId: owners.get(productId) ?? null }
      : row;
  };

  return Object.fromEntries(
    Object.entries(before).map(([table, rows]) => [table, rows.map(newOwner)]),
  );
}

function newOrganizations(): SqlRow[] {
  return selectRows(
    db,
    `SELECT "organization".* FROM "organization" JOIN "product" ON "product"."id" = "organization"."id"
     ORDER BY "organization"."id"`,
  );
}

function movedNames(names: readonly string[]): SqlRow[] {
  seedOrganization("acme");
  seedProduct("p", "acme", { createdAt: "2026-01-02T00:00:00.000+00:00" });

  for (const [index, name] of names.entries()) {
    seedProduct(`p${String(index).padStart(3, "0")}`, "acme", { name });
  }

  runMigration(MIGRATION);
  return newOrganizations();
}

beforeEach(() => {
  db = openDatabase();
});

afterEach(() => {
  db.close();
});

describe(MIGRATION, () => {
  it("moves every product after the first, with all its rows, and changes nothing else", () => {
    seedUser("ada");

    for (const [organizationId, products] of [
      ["none", []],
      ["solo", ["ledger"]],
      ["pair", ["invoicer", "planner"]],
      ["trio", ["tracker", "mailer", "booker"]],
    ] as const) {
      seedOrganization(organizationId);
      seedMember(organizationId, "ada", "owner");
      seedAccount(organizationId);

      for (const [index, productId] of products.entries()) {
        const createdAt = `2026-02-0${String(index + 1)}T00:00:00.000+00:00`;
        seedProduct(productId, organizationId, { createdAt });
        seedProductRows(productId, organizationId);
      }
    }

    const moved = ["booker", "mailer", "planner"];
    const before = snapshotTables(db);
    const expected = withRowsOfProductIn(before, new Map(moved.map((id) => [id, id])));

    runMigration(MIGRATION);

    const { organization, organization_member: members, ...others } = snapshotTables(db);
    const { organization: _organization, organization_member: _members, ...rest } = expected;
    expect(others).toEqual(rest);
    expect(organization?.slice(0, 4)).toEqual(before.organization);
    expect(members?.slice(0, 4)).toEqual(before.organization_member);
    expect(newOrganizations().map(({ id, name, slug }) => ({ id, name, slug }))).toEqual(
      moved.map((id) => ({ id, name: id, slug: id })),
    );
    expect(integrityProblems(db)).toEqual([]);
  });

  it("keeps the oldest product, whatever the date format and the order of the rows", () => {
    seedOrganization("dated");
    seedOrganization("tied");
    seedProduct("second", "dated", { createdAt: "2026-02-01 09:00:00" });
    seedProduct("first", "dated", { createdAt: "2026-02-01T08:00:00.000+00:00" });
    seedProduct("zeta", "tied");
    seedProduct("alpha", "tied");

    runMigration(MIGRATION);

    expect(
      selectRows(db, 'SELECT "id", "organizationId" AS "owner" FROM "product" ORDER BY "id"'),
    ).toEqual([
      { id: "alpha", owner: "tied" },
      { id: "first", owner: "dated" },
      { id: "second", owner: "second" },
      { id: "zeta", owner: "zeta" },
    ]);
  });

  it("gives each new organization every member once, with the role they have", () => {
    for (const user of ["ada", "ben", "cleo", "dan"]) {
      seedUser(user);
    }

    seedOrganization("acme", { createdByUserId: "ada" });
    seedOrganization("handed-over", { createdByUserId: "dan" });
    seedMember("acme", "ben", "admin");
    seedMember("acme", "cleo", "member");
    db.exec(
      `UPDATE "organization_member" SET "createdAt" = '2026-01-15 08:00:00' WHERE "userId" = 'cleo'`,
    );
    db.exec(`DELETE FROM "organization_member" WHERE "organizationId" = 'handed-over'`);
    seedMember("handed-over", "ada", "owner");
    seedMember("handed-over", "ben", "member");

    for (const organizationId of ["acme", "handed-over"]) {
      for (const position of ["a", "b", "c"]) {
        seedProduct(`${organizationId}-${position}`, organizationId);
      }
    }

    runMigration(MIGRATION);

    const membersOf = (organizationId: string) =>
      selectRows(
        db,
        `SELECT "userId", "role", "createdAt" FROM "organization_member" WHERE "organizationId" = ? ORDER BY "userId"`,
        organizationId,
      );

    expect(membersOf("acme")).toMatchObject([
      { userId: "ada", role: "owner" },
      { userId: "ben", role: "admin" },
      { userId: "cleo", role: "member", createdAt: "2026-01-15 08:00:00" },
    ]);
    expect(membersOf("handed-over")).toMatchObject([
      { userId: "ada", role: "owner" },
      { userId: "ben", role: "member" },
    ]);

    for (const organizationId of ["acme", "handed-over"]) {
      for (const position of ["b", "c"]) {
        expect(membersOf(`${organizationId}-${position}`)).toEqual(membersOf(organizationId));
      }
    }

    expect(newOrganizations().map(({ createdByUserId, id }) => [id, createdByUserId])).toEqual([
      ["acme-b", "ada"],
      ["acme-c", "ada"],
      ["handed-over-b", "dan"],
      ["handed-over-c", "dan"],
    ]);
  });

  it("keeps the further product of a deleted organization out of sight", () => {
    seedOrganization("gone", { deletedAt: NOW });
    seedProduct("kept", "gone");
    seedProduct("other", "gone");

    runMigration(MIGRATION);

    expect(newOrganizations()).toEqual([
      expect.objectContaining({ id: "other", deletedAt: NOW, createdByUserId: null }),
    ]);
  });

  it("makes the slug from the name, and makes one up when that one cannot be used", () => {
    const names = ["Late Invoices!", "acme", "Ab", "東京", "Cal.com", "cal com", ...reservedSlugs];

    const slugs = movedNames(names).map(({ slug }) => String(slug));

    expect(reservedSlugs.length).toBeGreaterThan(50);
    expect(slugs[0]).toBe("late-invoices");
    expect(slugs.slice(1, 4)).toEqual(
      Array.from({ length: 3 }, () => expect.stringMatching(MADE_UP_SLUG)),
    );
    expect(slugs.slice(4, 6)).toEqual(["cal-com", expect.stringMatching(MADE_UP_SLUG)]);
    expect(slugs.slice(6).filter((slug) => !MADE_UP_SLUG.test(slug))).toEqual([]);
  });

  it("gives any product name a valid name and a valid slug nobody else has", () => {
    const name = fc.oneof(
      fc.string({ unit: "grapheme", maxLength: 90 }),
      fc.string({ unit: fc.constantFrom("a", "B", "7", "-", " ", ".", "é"), maxLength: 90 }),
      fc.constantFrom("acme", "Acme", "pricing", "www.acme.example", "<b>Acme</b>", "xn--acme"),
    );

    fc.assert(
      fc
        .property(fc.array(name, { minLength: 1, maxLength: 5 }), (names) => {
          const organizations = movedNames(names);
          const slugs = organizations.map(({ slug }) => String(slug));

          expect(organizations).toHaveLength(names.length);
          expect(slugs.filter((slug) => !VALID_SLUG.test(slug))).toEqual([]);
          expect(slugs.filter((slug) => reservedSlugs.includes(slug))).toEqual([]);
          expect(new Set([...slugs, "acme"]).size).toBe(names.length + 1);
          expect(organizations.filter((row) => !VALID_NAME.test(String(row.name)))).toEqual([]);
        })
        .beforeEach(() => db.exec("BEGIN"))
        .afterEach(() => db.exec("ROLLBACK")),
      { numRuns: 60 },
    );
  });

  it("lets no organization have a second product afterwards", () => {
    seedOrganization("acme");
    seedProduct("first", "acme");
    runMigration(MIGRATION);

    expect(() => seedProduct("second", "acme")).toThrow(/UNIQUE.*product\.organizationId/);
  });
});
