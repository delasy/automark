import { defineConfig, devices, type ReporterDescription } from "@playwright/test";
import { webOrigin } from "./tests/ports";
import { EXPECT_TIMEOUT_MS, isCI, maxFailures, workerCount } from "./tests/support/e2e-env";
import { webServers } from "./tests/web-servers";

const htmlReporter: ReporterDescription = ["html", { outputFolder: "./playwright-report" }];

export default defineConfig({
  expect: { timeout: EXPECT_TIMEOUT_MS },
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  fullyParallel: true,
  forbidOnly: isCI,
  maxFailures,
  retries: isCI ? 2 : 0,
  workers: workerCount,
  reporter: isCI ? [["line"], ["github"], htmlReporter] : [htmlReporter],
  outputDir: "./test-results",
  use: {
    baseURL: webOrigin,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "setup",
      testMatch: /auth\.setup\.ts/,
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
      dependencies: ["setup"],
    },
  ],
  webServer: webServers(),
});
