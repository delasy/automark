import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { unstable_readConfig } from "wrangler";
import * as z from "zod";
import worker, * as entry from "../../src/index.js";

const ClassNamesSchema = z.array(z.string()).optional();

const DurableObjectConfigSchema = z.object({
  durable_objects: z.object({ bindings: z.array(z.object({ class_name: z.string() })) }),
  migrations: z.array(
    z.object({ new_classes: ClassNamesSchema, new_sqlite_classes: ClassNamesSchema }),
  ),
});

const config = DurableObjectConfigSchema.parse(
  unstable_readConfig({
    config: fileURLToPath(new URL("../../wrangler.jsonc", import.meta.url)),
  }),
);

describe("state worker entry", () => {
  it("answers every request with an empty 404", async () => {
    const res = worker.fetch();

    expect(res.status).toBe(404);
    expect(await res.text()).toBe("");
  });

  it("exports a class for every Durable Object wrangler.jsonc binds or migrates, and binds every class it exports", () => {
    const bound = config.durable_objects.bindings.map((binding) => binding.class_name);
    const migrated = config.migrations.flatMap((migration) => [
      ...(migration.new_classes ?? []),
      ...(migration.new_sqlite_classes ?? []),
    ]);
    const exportedClasses = Object.entries(entry)
      .filter(([name, value]) => name !== "default" && typeof value === "function")
      .map(([name]) => name);

    expect(bound.toSorted()).toEqual(exportedClasses.toSorted());
    expect(migrated.toSorted()).toEqual(exportedClasses.toSorted());
  });
});
