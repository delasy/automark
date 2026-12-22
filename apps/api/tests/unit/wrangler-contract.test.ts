import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";
import * as z from "zod";

vi.mock("../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/error-reporting.js")>()),
  reportError: vi.fn(),
  reportMessage: vi.fn(),
  addBreadcrumb: vi.fn(),
}));

vi.mock("../../src/services/index.js", () => ({ teamPlanBillingService: {} }));

const MigrationSchema = z.object({
  tag: z.string(),
  new_classes: z.array(z.string()).optional(),
  new_sqlite_classes: z.array(z.string()).optional(),
  deleted_classes: z.array(z.string()).optional(),
  renamed_classes: z.array(z.object({ from: z.string(), to: z.string() })).optional(),
});

const DurableObjectBindingSchema = z.object({
  name: z.string(),
  class_name: z.string(),
  script_name: z.string().optional(),
});

const WranglerSchema = z.object({
  name: z.string(),
  durable_objects: z.object({ bindings: z.array(DurableObjectBindingSchema) }),
  migrations: z.array(MigrationSchema).optional(),
  queues: z.unknown().optional(),
  triggers: z.object({ crons: z.array(z.string()) }).optional(),
});

type WranglerConfig = z.infer<typeof WranglerSchema>;
type Migration = z.infer<typeof MigrationSchema>;

function wranglerConfig(relativePath: string): WranglerConfig {
  const configPath = fileURLToPath(new URL(relativePath, import.meta.url));

  return WranglerSchema.parse(
    ts.parseConfigFileTextToJson(configPath, readFileSync(configPath, "utf8")).config,
  );
}

function migratedClasses(migrations: readonly Migration[]): Set<string> {
  const classes = new Set<string>();

  for (const migration of migrations) {
    for (const created of [
      ...(migration.new_classes ?? []),
      ...(migration.new_sqlite_classes ?? []),
    ]) {
      expect(classes.has(created), `${migration.tag} creates ${created} twice`).toBe(false);
      classes.add(created);
    }

    for (const { from, to } of migration.renamed_classes ?? []) {
      expect(classes.delete(from), `${migration.tag} renames unknown ${from}`).toBe(true);
      classes.add(to);
    }

    for (const deleted of migration.deleted_classes ?? []) {
      expect(classes.delete(deleted), `${migration.tag} deletes unknown ${deleted}`).toBe(true);
    }
  }

  return classes;
}

const { cronExpressions } = await import("../../src/cron.js");
const entry: Record<string, unknown> = await import("../../src/index.js");
const stateEntry: Record<string, unknown> = await import("@automark/state-worker");

const api = wranglerConfig("../../wrangler.jsonc");
const state = wranglerConfig("../../../state-worker/wrangler.jsonc");

function localBindings(config: WranglerConfig) {
  return config.durable_objects.bindings.filter((binding) => binding.script_name === undefined);
}

describe("wrangler.jsonc and the api Worker code", () => {
  it("schedules exactly the cron expressions the scheduled handler registers jobs for", () => {
    const crons = api.triggers?.crons ?? [];

    expect(new Set(crons).size).toBe(crons.length);
    expect([...crons].sort()).toEqual(Object.values(cronExpressions).sort());
  });

  it("binds no Durable Object of its own, needs no migrations and uses no queues", () => {
    expect(localBindings(api)).toEqual([]);
    expect(api.migrations).toBeUndefined();
    expect(api.queues).toBeUndefined();
    expect(Object.keys(entry)).toEqual(["default"]);
  });

  it("binds every Durable Object it borrows to a class the named Worker binds, migrates and exports", () => {
    const borrowed = api.durable_objects.bindings.filter(
      (binding) => binding.script_name !== undefined,
    );
    const stateClasses = migratedClasses(state.migrations ?? []);

    expect(borrowed.length).toBeGreaterThan(0);

    for (const binding of borrowed) {
      expect(binding.script_name).toBe(state.name);
      expect(localBindings(state)).toContainEqual({
        name: binding.name,
        class_name: binding.class_name,
      });
      expect(stateClasses.has(binding.class_name), `${binding.class_name} migration`).toBe(true);
      expect(typeof stateEntry[binding.class_name], `${binding.class_name} export`).toBe(
        "function",
      );
    }
  });
});
