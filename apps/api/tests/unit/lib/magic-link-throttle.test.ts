import { storageKeys } from "@automark/shared/constants";
import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  durableObjectCalls,
  resetCloudflareFakes,
  respondWith,
} from "../../helpers/cloudflare-workers.js";

const { envState } = vi.hoisted(() => ({ envState: { E2E: false } }));

vi.mock("../../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../src/lib/error-reporting.js")>()),
  reportError: vi.fn(),
}));

vi.mock("../../../src/env.js", () => ({ env: envState }));

const { MagicLinkSendThrottle } = await import("../../../src/lib/magic-link-throttle.js");

const EMAIL = "alice@automark.com";
const EMAIL_KEY = storageKeys.magicLinkSend(createHash("sha256").update(EMAIL).digest("hex"));

beforeEach(() => {
  vi.clearAllMocks();
  resetCloudflareFakes();
  envState.E2E = false;
});

describe("MagicLinkSendThrottle", () => {
  it("allows the send without touching the limiter when running in E2E mode", async () => {
    envState.E2E = true;

    expect(await new MagicLinkSendThrottle().tryAcquire(EMAIL)).toBe(true);
    expect(durableObjectCalls).toHaveLength(0);
  });

  it("hashes the email so no raw recipient address lands in the object name", async () => {
    respondWith("RATE_LIMITER", "token-bucket", () => ({ allowed: true }));

    await new MagicLinkSendThrottle().tryAcquire(EMAIL);

    const name = durableObjectCalls[0]?.name;
    expect(name).toBe(EMAIL_KEY);
    expect(name).not.toContain(EMAIL);
  });
});
