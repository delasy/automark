import { testMaxWorkers } from "@automark/vitest-config";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    maxWorkers: testMaxWorkers(),
    testTimeout: 10_000,
    globalSetup: ["./tests/global-setup.ts"],
    setupFiles: ["./tests/setup.ts"],
    include: ["tests/**/*.test.ts"],
    env: { CHECKPOINT_DISABLE: "1", PRISMA_HIDE_UPDATE_MESSAGE: "1" },
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: [
        "src/constants.ts",
        "src/env.ts",
        "src/index.ts",
        "src/repositories/index.ts",
        "src/seed/**",
        "src/**/*.d.ts",
      ],
      thresholds: { 100: true },
    },
  },
  resolve: {
    alias: [{ find: /^(\.{1,2}\/.*)\.js$/, replacement: "$1" }],
  },
});
