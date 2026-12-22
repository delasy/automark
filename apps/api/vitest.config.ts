import { testMaxWorkers, workerTestAliases } from "@automark/vitest-config";
import { config as loadDotenv } from "dotenv";
import { availableParallelism } from "node:os";
import { defineConfig } from "vitest/config";

const dotenvResult = loadDotenv();
const envFromDotenv = dotenvResult.parsed ?? {};

const testEnv = {
  RESEND_API_KEY: "re_integration_test_key",
  ...envFromDotenv,
};

export default defineConfig({
  test: {
    environment: "node",
    maxWorkers: testMaxWorkers() ?? Math.max(availableParallelism() - 1, 1),
    setupFiles: ["./tests/setup.ts"],
    testTimeout: 10_000,
    env: testEnv,
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/app-type.ts", "src/index.ts", "src/**/*.d.ts"],
      thresholds: { 100: true },
    },
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["tests/unit/**/*.test.ts"],
          execArgv: ["--disallow-code-generation-from-strings"],
        },
      },
      {
        extends: true,
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.ts"],
          globalSetup: ["./tests/local-d1-global-setup.ts", "./tests/emulator-global-setup.ts"],
          setupFiles: [
            "./tests/setup.ts",
            "./tests/local-d1-setup.ts",
            "./tests/emulator-setup.ts",
            "./tests/integration-setup.ts",
          ],
        },
      },
    ],
  },
  resolve: { alias: workerTestAliases(import.meta.url) },
});
