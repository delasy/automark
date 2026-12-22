// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";

async function loadZodConfig(): Promise<void> {
  vi.resetModules();
  await import("../../src/lib/zod-config");
}

beforeEach(() => {
  z.config({ jitless: false });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("zod config", () => {
  it("turns off Zod's eval-compiled parsers in the browser, where the CSP forbids eval", async () => {
    await loadZodConfig();

    expect(z.config().jitless).toBe(true);
  });

  it("leaves Zod's parsers alone on the server", async () => {
    vi.stubGlobal("window", undefined);

    await loadZodConfig();

    expect(z.config().jitless).toBe(false);
  });
});
