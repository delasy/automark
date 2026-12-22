import { workersEnv } from "#env";
import { fileURLToPath } from "node:url";
import { defineConfig, type ViteUserConfig } from "vitest/config";

const LOCAL_MAX_WORKERS = 2;

type ResolveAliases = NonNullable<NonNullable<ViteUserConfig["resolve"]>["alias"]>;

const JS_EXTENSION_ALIAS = { find: /^(\.{1,2}\/.*)\.js$/, replacement: "$1" };

export function testMaxWorkers(): number | undefined {
  const env = workersEnv();
  return env.TEST_MAX_WORKERS ?? (env.CI ? undefined : LOCAL_MAX_WORKERS);
}

export function workerTestAliases(configUrl: string): ResolveAliases {
  return [
    JS_EXTENSION_ALIAS,
    {
      find: "cloudflare:workers",
      replacement: fileURLToPath(new URL("./tests/helpers/cloudflare-workers.ts", configUrl)),
    },
  ];
}

interface NodeTestConfigOptions {
  coverageExclude?: string[];
  coverageInclude?: string[];
  jsExtensionAlias?: boolean;
}

export function nodeTestConfig({
  coverageExclude,
  coverageInclude = ["src/**/*.ts"],
  jsExtensionAlias = false,
}: NodeTestConfigOptions = {}): ViteUserConfig {
  return defineConfig({
    test: {
      environment: "node",
      maxWorkers: testMaxWorkers(),
      include: ["tests/**/*.test.ts"],
      coverage: {
        provider: "v8",
        include: coverageInclude,
        ...(coverageExclude ? { exclude: coverageExclude } : {}),
        thresholds: { 100: true },
      },
    },
    ...(jsExtensionAlias ? { resolve: { alias: [JS_EXTENSION_ALIAS] } } : {}),
  });
}
