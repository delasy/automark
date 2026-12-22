import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { defineConfig } from "prisma/config";

const localStateDirectory = path.join(
  import.meta.dirname,
  "..",
  "..",
  "..",
  ".wrangler",
  "state",
  "v3",
  "d1",
  "miniflare-D1DatabaseObject",
);

function resolveLocalDatabase(): string | undefined {
  if (!existsSync(localStateDirectory)) {
    return undefined;
  }

  const file = readdirSync(localStateDirectory).find(
    (name) => name.endsWith(".sqlite") && name !== "metadata.sqlite",
  );

  return file === undefined ? undefined : path.join(localStateDirectory, file);
}

const localDatabase = resolveLocalDatabase();

export default defineConfig({
  schema: path.join(import.meta.dirname, "schema"),
  datasource: {
    url: localDatabase === undefined ? "file:./.d1/missing.sqlite" : `file:${localDatabase}`,
  },
  migrations: {
    seed: "tsx prisma/seed.ts",
  },
});
