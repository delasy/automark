import { testMaxWorkers, workerTestAliases } from "@automark/vitest-config";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    maxWorkers: testMaxWorkers(),
    include: ["tests/unit/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.d.ts"],
      thresholds: { 100: true },
    },
  },
  resolve: { alias: workerTestAliases(import.meta.url) },
});
