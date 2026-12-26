import { defineConfig, devices, type ReporterDescription } from "@playwright/test";
import { webOrigin } from "./tests/ports";
import {
  EXPECT_TIMEOUT_MS,
  isCI,
  maxFailures,
  runsOtherBrowsers,
  workerCount,
} from "./tests/support/e2e-env";
import { webServers } from "./tests/web-servers";

const htmlReporter: ReporterDescription = ["html", { outputFolder: "./playwright-report" }];

const otherBrowsers = [
  { device: devices["Desktop Firefox"], name: "firefox" },
  { device: devices["Desktop Safari"], name: "webkit" },
];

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
    ...(runsOtherBrowsers
      ? otherBrowsers.map(({ device, name }) => ({
          name,
          use: { ...device },
          dependencies: ["setup"],
          grep: /@browsers/u,
        }))
      : []),
  ],
  webServer: webServers(),
});
