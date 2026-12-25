import { execFileSync } from "node:child_process";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { sharedScratchD1Template } from "../helpers/scratch-d1.js";
import { describeSchema } from "./schema-shape.js";

const PACKAGE_DIR = fileURLToPath(new URL("../../", import.meta.url));
const PRISMA_DIFF_TIMEOUT_MS = 60_000;

const APPROVED_DRIFT: Record<string, string> = {
  "trigger organization_owner_membership": "makes the creator the owner on insert",
};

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
