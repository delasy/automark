import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import path from "node:path";
import * as z from "zod";

const packageRoot = path.join(import.meta.dirname, "..");
const migrationsDirectory = path.join(packageRoot, "migrations");

const nameSchema = z
  .string()
  .min(1)
  .max(60)
  .regex(/^[a-z0-9]+(?:_[a-z0-9]+)*$/, "use snake_case");

function run(command: string, args: string[]): void {
  execFileSync(command, args, { cwd: packageRoot, stdio: "inherit" });
}

function listMigrations(): string[] {
  return readdirSync(migrationsDirectory)
    .filter((file) => file.endsWith(".sql"))
    .sort();
}

const parsed = nameSchema.safeParse(process.argv[2]);

if (!parsed.success) {
  console.error("usage: bun run --cwd packages/db db:migrate:create <snake_case_name>");
  process.exit(1);
}

const before = new Set(listMigrations());

run("wrangler", ["d1", "migrations", "create", "automark", parsed.data]);

const created = listMigrations().find((file) => !before.has(file));

if (created === undefined) {
  console.error("wrangler did not create a migration file");
  process.exit(1);
}

run("prisma", [
  "migrate",
  "diff",
  "--config=prisma/prisma.config.ts",
  "--from-config-datasource",
  "--to-schema",
  "prisma/schema",
  "--script",
  "-o",
  path.join("migrations", created),
]);

console.log(
  `\nWrote migrations/${created} — review the SQL, then run bun run --cwd packages/db db:migrate:dev.`,
);
