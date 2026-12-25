import { httpStatus } from "@huglead/shared/constants";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { unstable_dev } from "wrangler";
import { env } from "../../src/env.js";
import { localD1Copies } from "../helpers/local-d1.js";

type ApiWorker = Awaited<ReturnType<typeof unstable_dev>>;

const API_DIR = fileURLToPath(new URL("../..", import.meta.url));
const BOOT_TIMEOUT_MS = 120_000;
const TEST_TIMEOUT_MS = 60_000;
const COLD_START_TIMEOUT_MS = 30_000;
const REQUEST_TIMEOUT_MS = 10_000;

function webOrigin(): string {
  const [origin] = env.CORS_ORIGIN;

  if (origin === undefined) {
    throw new Error("CORS_ORIGIN lists no origin");
  }

  return origin;
}

describe("the api Worker on a fresh isolate", () => {
  let worker: ApiWorker;
  let scratchDir: string;

  async function fetchWithin(
    requestPath: string,
    init: RequestInit,
    timeoutMs: number,
  ): Promise<Response> {
    const url = new URL(requestPath, `http://${worker.address}:${String(worker.port)}`);

    try {
      return await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    } catch (err) {
      if (err instanceof DOMException && err.name === "TimeoutError") {
        throw new Error(
          `${init.method ?? "GET"} ${requestPath} got no response within ${String(timeoutMs)} ms`,
          { cause: err },
        );
      }

      throw err;
    }
  }

  beforeEach(async () => {
    scratchDir = mkdtempSync(path.join(tmpdir(), "huglead-api-isolate-"));
    cpSync(localD1Copies().template, path.join(scratchDir, "v3"), { recursive: true });
    vi.stubEnv("WRANGLER_REGISTRY_PATH", path.join(scratchDir, "registry"));
    worker = await unstable_dev(path.join(API_DIR, "src", "index.ts"), {
      config: path.join(API_DIR, "wrangler.jsonc"),
      envFiles: [path.join(API_DIR, ".env")],
      vars: { POSTHOG_KEY: "" },
      persistTo: scratchDir,
      logLevel: "none",
      experimental: { disableExperimentalWarning: true },
    });
  }, BOOT_TIMEOUT_MS);

  afterEach(async () => {
    await worker.stop();
    vi.unstubAllEnvs();
    rmSync(scratchDir, { recursive: true, force: true });
  }, BOOT_TIMEOUT_MS);

  it(
    "answers a session-gated request after a CORS preflight was the isolate's first event",
    async () => {
      const preflight = await fetchWithin(
        "/api/organizations",
        {
          method: "OPTIONS",
          headers: {
            origin: webOrigin(),
            "access-control-request-method": "POST",
            "access-control-request-headers": "content-type",
          },
        },
        COLD_START_TIMEOUT_MS,
      );

      expect(preflight.status).toBe(httpStatus.NO_CONTENT);

      const organizations = await fetchWithin(
        "/api/organizations",
        { headers: { origin: webOrigin() } },
        REQUEST_TIMEOUT_MS,
      );

      expect(organizations.status).toBe(httpStatus.UNAUTHORIZED);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "answers requests that arrive while the first one is still starting sign-in",
    async () => {
      const [issuer, openId, organizations] = await Promise.all(
        [
          "/.well-known/oauth-authorization-server/api/auth",
          "/api/auth/.well-known/openid-configuration",
          "/api/organizations",
        ].map((path) => fetchWithin(path, {}, COLD_START_TIMEOUT_MS)),
      );

      expect(issuer?.status).toBe(httpStatus.OK);
      expect(openId?.status).toBe(httpStatus.OK);
      expect(organizations?.status).toBe(httpStatus.UNAUTHORIZED);
    },
    TEST_TIMEOUT_MS,
  );
});
