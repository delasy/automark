import { beforeEach, describe, expect, it } from "vitest";
import { claimOnce, readClaim, releaseClaim } from "../../../src/lib/claims.js";
import {
  durableObjectCalls,
  resetCloudflareFakes,
  respondWith,
} from "../../helpers/cloudflare-workers.js";

beforeEach(() => {
  resetCloudflareFakes();
});

function requestBody(index = 0): unknown {
  const init = durableObjectCalls[index]?.init as { body: string };
  return JSON.parse(init.body);
}

describe("claimOnce", () => {
  it("claims the key's own object with the ttl and a default value", async () => {
    respondWith("CLAIMS", "claim", () => ({ claimed: true }));

    expect(await claimOnce("nonce:abc", 60_000)).toBe(true);
    expect(durableObjectCalls).toEqual([
      expect.objectContaining({ action: "claim", name: "nonce:abc", namespace: "CLAIMS" }),
    ]);
    expect(requestBody()).toEqual({ ttlMs: 60_000, value: "1" });
  });

  it("passes a caller-supplied value, which is what a lock token rides on", async () => {
    respondWith("CLAIMS", "claim", () => ({ claimed: true }));

    await claimOnce("lock:1", 30_000, "token-1");

    expect(requestBody()).toEqual({ ttlMs: 30_000, value: "token-1" });
  });

  it("returns false when the key is already claimed", async () => {
    respondWith("CLAIMS", "claim", () => ({ claimed: false }));

    expect(await claimOnce("nonce:abc", 60_000)).toBe(false);
  });
});

describe("readClaim", () => {
  it("returns the stored value", async () => {
    respondWith("CLAIMS", "read", () => ({ value: "token-1" }));

    expect(await readClaim("lock:1")).toBe("token-1");
    expect(durableObjectCalls).toEqual([
      expect.objectContaining({ action: "read", name: "lock:1" }),
    ]);
  });

  it("returns null when nothing is held", async () => {
    respondWith("CLAIMS", "read", () => ({ value: null }));

    expect(await readClaim("lock:1")).toBeNull();
  });
});

describe("releaseClaim", () => {
  it("releases unconditionally when no value is given", async () => {
    await releaseClaim("lock:1");

    expect(requestBody()).toEqual({});
  });

  it("releases only for the matching holder when a value is given", async () => {
    await releaseClaim("lock:1", "token-1");

    expect(requestBody()).toEqual({ value: "token-1" });
  });
});
