import { statSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { unstable_startWorker } from "wrangler";
import * as z from "zod";

const RegistryEnvSchema = z.object({
  WRANGLER_REGISTRY_PATH: z.string().optional(),
  XDG_CONFIG_HOME: z.string().optional(),
});

const registryEnv = RegistryEnvSchema.parse(process.env);

const { values } = parseArgs({
  options: {
    "env-file": { type: "string", multiple: true },
    "inspector-port": { type: "string" },
    "persist-to": { type: "string" },
    port: { type: "string" },
    var: { type: "string", multiple: true },
  },
});

function requiredPort(name: "inspector-port" | "port"): number {
  const port = Number(values[name]);

  if (!Number.isInteger(port) || port <= 0) {
    throw new Error(`wrangler-dev: --${name} must be a port, got ${String(values[name])}`);
  }

  return port;
}

function plainTextVars(
  pairs: readonly string[],
): Record<string, { type: "plain_text"; value: string }> {
  const vars: Record<string, { type: "plain_text"; value: string }> = {};

  for (const pair of pairs) {
    const colon = pair.indexOf(":");

    if (colon <= 0) {
      throw new Error(`wrangler-dev: --var takes KEY:VALUE, got ${pair}`);
    }

    vars[pair.slice(0, colon)] = { type: "plain_text", value: pair.slice(colon + 1) };
  }

  return vars;
}

function isDirectory(path: string): boolean {
  return statSync(path, { throwIfNoEntry: false })?.isDirectory() ?? false;
}

function devRegistryPath(): string {
  const override = registryEnv.WRANGLER_REGISTRY_PATH;

  if (override !== undefined && override !== "") {
    return override;
  }

  const legacy = join(homedir(), ".wrangler");
  const xdgConfig = registryEnv.XDG_CONFIG_HOME ?? join(homedir(), ".config");
  const configDir = isDirectory(legacy) ? legacy : join(xdgConfig, ".wrangler");

  return join(configDir, "registry");
}

const persistTo = values["persist-to"];

const worker = await unstable_startWorker({
  config: resolve("wrangler.jsonc"),
  envFiles: values["env-file"],
  bindings: plainTextVars(values.var ?? []),
  dev: {
    watch: false,
    server: { port: requiredPort("port") },
    inspector: { port: requiredPort("inspector-port") },
    persist: persistTo === undefined ? undefined : resolve(persistTo),
    registry: devRegistryPath(),
  },
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void worker.dispose().finally(() => process.exit(0));
  });
}
