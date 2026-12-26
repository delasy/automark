import { PrismaD1 } from "@prisma/adapter-d1";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openLocalD1, type LocalD1 } from "../src/local-d1.js";

const START_TIMEOUT_MS = 60_000;

type Connection = Awaited<ReturnType<PrismaD1["connect"]>>;

let dir: string;
let local: LocalD1;
let connection: Connection;

function query(sql: string) {
  return { sql, args: [], argTypes: [] };
}

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), "huglead-local-d1-"));
  local = await openLocalD1({ databaseId: "local", persistPath: dir });
  connection = await new PrismaD1(local.database).connect();
  await connection.executeScript("CREATE TABLE page (url TEXT PRIMARY KEY, reads INTEGER, note);");
}, START_TIMEOUT_MS);

afterAll(async () => {
  await local.dispose();
  rmSync(dir, { recursive: true, force: true });
});

describe("openLocalD1", () => {
  it("keeps the type of every value, and counts the rows that a statement changed", async () => {
    const insert = "INSERT INTO page VALUES (?, ?, ?)";
    const argType = { scalarType: "unknown", arity: "scalar" } as const;

    await expect(
      connection.executeRaw({
        sql: insert,
        args: ["https://acme.example/ü", 7, null],
        argTypes: [argType, argType, argType],
      }),
    ).resolves.toBe(1);
    await expect(
      connection.queryRaw(query("SELECT url, reads, note FROM page")),
    ).resolves.toMatchObject({
      columnNames: ["url", "reads", "note"],
      rows: [["https://acme.example/ü", 7, null]],
    });
  });

  it("passes on why the database refused a statement", async () => {
    const insert = query("INSERT INTO page VALUES ('https://twice.example', 1, NULL)");
    await connection.executeRaw(insert);

    await expect(connection.executeRaw(insert)).rejects.toMatchObject({
      cause: { kind: "UniqueConstraintViolation", constraint: { fields: ["url"] } },
    });
  });
});
