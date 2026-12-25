import { time } from "@huglead/shared/constants";
import type { PlaywrightTestConfig } from "@playwright/test";
import {
  apiBaseUrl,
  apiInspectorPort,
  apiPort,
  stateWorkerInspectorPort,
  stateWorkerPort,
  webOrigin,
  webPort,
} from "./ports";

type WebServers = NonNullable<PlaywrightTestConfig["webServer"]>;

export const e2eCdnUrl = "https://dev.cdn.huglead.com";

const apiVars: Readonly<Record<string, string>> = {
  APP_URL: webOrigin,
  BASE_URL: apiBaseUrl,
  BETTER_AUTH_URL: apiBaseUrl,
  CDN_URL: e2eCdnUrl,
  COOKIE_DOMAIN: "localhost",
  CORS_ORIGIN: webOrigin,
  E2E: "true",
  GOOGLE_OAUTH_CLIENT_ID: "e2e-google-client-id",
  GOOGLE_OAUTH_CLIENT_SECRET: "e2e-google-client-secret",
  MCP_BASE_URL: "",
  PADDLE_API_KEY: "",
  PADDLE_WEBHOOK_SECRET: "",
  RESEND_API_KEY: "re_e2e_test_key",
};

function varFlags(vars: Readonly<Record<string, string>>): string[] {
  return Object.entries(vars).map(([key, value]) => `--var ${key}:${value}`);
}

function wranglerDev(workspace: string): string {
  return `cd ../${workspace} && node ../web/tests/support/wrangler-dev.ts`;
}

const stateWorkerCommand = [
  wranglerDev("state-worker"),
  "--persist-to ../../.wrangler/state",
  `--port ${stateWorkerPort}`,
  `--inspector-port ${stateWorkerInspectorPort}`,
].join(" ");

const apiCommand = [
  wranglerDev("api"),
  "--env-file .env",
  "--persist-to ../../.wrangler/state",
  `--port ${apiPort}`,
  `--inspector-port ${apiInspectorPort}`,
  ...varFlags(apiVars),
].join(" ");

export function webServers(): WebServers {
  return [
    {
      command: stateWorkerCommand,
      wait: { stdout: /Ready on https?:\/\// },
      timeout: time.TWO_MINUTES,
      gracefulShutdown: { signal: "SIGINT", timeout: time.FIVE_SECONDS },
    },
    {
      command: apiCommand,
      url: `${apiBaseUrl}/api/ready`,
      reuseExistingServer: false,
      timeout: time.TWO_MINUTES,
      gracefulShutdown: { signal: "SIGINT", timeout: time.FIVE_SECONDS },
    },
    {
      command: "rm -rf .next/server/route-cache && bun run start",
      url: `${webOrigin}/api/ready`,
      reuseExistingServer: false,
      timeout: time.TWO_MINUTES,
      env: {
        NEXT_PUBLIC_API_URL: apiBaseUrl,
        NEXT_PUBLIC_PADDLE_CLIENT_TOKEN: "",
        PORT: String(webPort),
      },
    },
  ];
}
