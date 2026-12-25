import fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

await import("../../src/env.js");

beforeEach(() => {
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

function stubProductionEnv(e2e: string | undefined): void {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("TURNSTILE_SECRET_KEY", "0x4AAAAAAAproductionTurnstileSecret");
  vi.stubEnv("E2E", e2e);
}

describe("env TURNSTILE_SECRET_KEY refine", () => {
  it("rejects the Cloudflare always-pass test secret when NODE_ENV is production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("TURNSTILE_SECRET_KEY", "1x0000000000000000000000000000000AA");

    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(import("../../src/env.js")).rejects.toThrow("Invalid environment variables");

    consoleErrorSpy.mockRestore();
  });

  it("rejects the Cloudflare always-fail test secret when NODE_ENV is production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("TURNSTILE_SECRET_KEY", "2x0000000000000000000000000000000AA");

    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(import("../../src/env.js")).rejects.toThrow("Invalid environment variables");

    consoleErrorSpy.mockRestore();
  });

  it("rejects the Cloudflare spam test secret when NODE_ENV is production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("TURNSTILE_SECRET_KEY", "3x0000000000000000000000000000000AA");

    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(import("../../src/env.js")).rejects.toThrow("Invalid environment variables");

    consoleErrorSpy.mockRestore();
  });

  it("accepts the Cloudflare always-pass test secret in development", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("TURNSTILE_SECRET_KEY", "1x0000000000000000000000000000000AA");

    const mod = await import("../../src/env.js");

    expect(mod.env.TURNSTILE_SECRET_KEY).toBe("1x0000000000000000000000000000000AA");
    expect(mod.env.NODE_ENV).toBe("development");
  });
});

describe("env E2E gate", () => {
  it("refuses to boot with E2E=true under NODE_ENV=production, naming the E2E check", async () => {
    stubProductionEnv("true");
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(import("../../src/env.js")).rejects.toThrow("Invalid environment variables");

    expect(consoleErrorSpy).toHaveBeenCalledExactlyOnceWith("Invalid environment variables:", {
      errors: [],
      properties: { E2E: { errors: ["E2E=true is not allowed in production"] } },
    });
    consoleErrorSpy.mockRestore();
  });

  it("boots under NODE_ENV=production with E2E=false", async () => {
    stubProductionEnv("false");

    const mod = await import("../../src/env.js");

    expect(mod.env.NODE_ENV).toBe("production");
    expect(mod.env.E2E).toBe(false);
  });

  it("keeps E2E off when the variable is absent", async () => {
    stubProductionEnv(undefined);

    const mod = await import("../../src/env.js");

    expect(mod.env.E2E).toBe(false);
  });
});

describe("env CORS_ORIGIN refine", () => {
  it("rejects a wildcard CORS_ORIGIN", async () => {
    vi.stubEnv("CORS_ORIGIN", "*");

    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(import("../../src/env.js")).rejects.toThrow("Invalid environment variables");

    consoleErrorSpy.mockRestore();
  });

  it("rejects a wildcard mixed with explicit origins", async () => {
    vi.stubEnv("CORS_ORIGIN", "https://ok.example,*");

    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(import("../../src/env.js")).rejects.toThrow("Invalid environment variables");

    consoleErrorSpy.mockRestore();
  });

  it("accepts explicit origins", async () => {
    vi.stubEnv("CORS_ORIGIN", "https://ok.example,https://also-ok.example");

    const mod = await import("../../src/env.js");

    expect(mod.env.CORS_ORIGIN).toEqual(["https://ok.example", "https://also-ok.example"]);
  });
});

const OPTIONAL_SECRETS = [
  "PADDLE_API_KEY",
  "PADDLE_ORGANIZATION_PLAN_PRODUCT_ID",
  "PADDLE_WEBHOOK_SECRET",
  "RESEND_API_KEY",
] as const;

interface SecretSetting {
  raw: string | undefined;
  expected: string | undefined;
}

const blankSetting = fc
  .stringMatching(/^[ \t\n]*$/)
  .map((raw): SecretSetting => ({ raw, expected: undefined }));
const absentSetting = fc.constant<SecretSetting>({ raw: undefined, expected: undefined });
const filledSetting = fc
  .string({ minLength: 1 })
  .filter((raw) => raw.trim() !== "" && !raw.includes("\0"))
  .map((raw): SecretSetting => ({ raw, expected: raw }));

describe("env optional secrets", () => {
  it("reads a blank or absent optional secret as unset and keeps any other value verbatim", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.tuple(
          ...OPTIONAL_SECRETS.map(() => fc.oneof(blankSetting, absentSetting, filledSetting)),
        ),
        async (settings) => {
          vi.resetModules();
          OPTIONAL_SECRETS.forEach((name, index) => {
            vi.stubEnv(name, settings[index]?.raw);
          });

          const { env } = await import("../../src/env.js");

          expect(OPTIONAL_SECRETS.map((name) => env[name])).toEqual(
            settings.map((setting) => setting.expected),
          );
        },
      ),
      { numRuns: 30 },
    );
  });
});

describe("env PADDLE_ORGANIZATION_PLAN_PRODUCT_ID", () => {
  it.each([
    { name: "the former name alone", current: undefined, former: "pro_real", expected: "pro_real" },
    {
      name: "the former name beside the placeholder sync-env.sh adds",
      current: "pro_...",
      former: "pro_real",
      expected: "pro_real",
    },
    { name: "the current name", current: "pro_real", former: undefined, expected: "pro_real" },
    {
      name: "the current name beside a former placeholder",
      current: "pro_real",
      former: "pro_...",
      expected: "pro_real",
    },
    { name: "a blank former name", current: "pro_real", former: " ", expected: "pro_real" },
  ])("reads the product from $name", async ({ current, expected, former }) => {
    vi.stubEnv("PADDLE_ORGANIZATION_PLAN_PRODUCT_ID", current);
    vi.stubEnv("PADDLE_TEAM_PLAN_PRODUCT_ID", former);

    const { env } = await import("../../src/env.js");

    expect(env.PADDLE_ORGANIZATION_PLAN_PRODUCT_ID).toBe(expected);
  });
});

const LEAD_ENGINE_SECRETS = [
  "APIFY_TOKEN",
  "CONTEXT_DEV_API_KEY",
  "OPENROUTER_API_KEY",
  "SOCIALDATA_API_KEY",
  "TREG_TOKEN",
  "WEBHOOK_SECRET",
] as const;

describe("env lead engine secrets", () => {
  async function readSecrets(raw: string | undefined): Promise<Array<string | undefined>> {
    LEAD_ENGINE_SECRETS.forEach((name) => vi.stubEnv(name, raw));
    const { env } = await import("../../src/env.js");

    return LEAD_ENGINE_SECRETS.map((name) => env[name]);
  }

  it.each([
    ["missing", undefined],
    ["blank", "  "],
  ])("boots in production with all six %s", async (_case, raw) => {
    stubProductionEnv("false");

    expect(await readSecrets(raw)).toEqual(LEAD_ENGINE_SECRETS.map(() => undefined));
  });

  it("drops the whitespace pasted around a key", async () => {
    expect(await readSecrets(" key-1\n")).toEqual(LEAD_ENGINE_SECRETS.map(() => "key-1"));
  });
});

describe("env MCP_BASE_URL", () => {
  it.each([
    ["missing", undefined, "https://api.huglead.test"],
    ["blank", " ", "https://api.huglead.test"],
    ["its own host with a trailing slash", "https://mcp.huglead.test/", "https://mcp.huglead.test"],
  ])("is an origin to add a path to when it is %s", async (_case, raw, expected) => {
    vi.stubEnv("BASE_URL", "https://api.huglead.test");
    vi.stubEnv("MCP_BASE_URL", raw);

    const { env } = await import("../../src/env.js");

    expect(env.MCP_BASE_URL).toBe(expected);
  });
});

describe("env RELEASE coercion", () => {
  it("coerces a whitespace-only release to undefined", async () => {
    vi.stubEnv("RELEASE", "   ");

    const mod = await import("../../src/env.js");

    expect(mod.env.RELEASE).toBeUndefined();
  });

  it("keeps a release sha", async () => {
    vi.stubEnv("RELEASE", "0123abcd");

    const mod = await import("../../src/env.js");

    expect(mod.env.RELEASE).toBe("0123abcd");
  });
});

describe("env POSTHOG_KEY", () => {
  it("coerces a blank key to undefined, the way an unset deploy variable renders", async () => {
    vi.stubEnv("POSTHOG_KEY", "   ");

    const mod = await import("../../src/env.js");

    expect(mod.env.POSTHOG_KEY).toBeUndefined();
  });

  it("keeps a PostHog project token", async () => {
    vi.stubEnv("POSTHOG_KEY", "phc_abc123XYZ");

    const mod = await import("../../src/env.js");

    expect(mod.env.POSTHOG_KEY).toBe("phc_abc123XYZ");
  });

  it("rejects a value that is not a PostHog project token, such as a personal API key", async () => {
    vi.stubEnv("POSTHOG_KEY", "phx_personal_key");

    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(import("../../src/env.js")).rejects.toThrow("Invalid environment variables");

    consoleErrorSpy.mockRestore();
  });
});

describe("env R2 endpoint settings", () => {
  it("leaves the R2 endpoint unset when absent, so storage keeps the account host", async () => {
    vi.stubEnv("R2_ENDPOINT", undefined);

    const mod = await import("../../src/env.js");

    expect(mod.env.R2_ENDPOINT).toBeUndefined();
  });

  it("treats an empty R2 endpoint as unset and trims a trailing slash", async () => {
    vi.stubEnv("R2_ENDPOINT", "");
    expect((await import("../../src/env.js")).env.R2_ENDPOINT).toBeUndefined();

    vi.resetModules();
    vi.stubEnv("R2_ENDPOINT", "http://localhost:4566/");
    expect((await import("../../src/env.js")).env.R2_ENDPOINT).toBe("http://localhost:4566");
  });

  it("refuses to boot with an R2 endpoint that is not a URL", async () => {
    vi.stubEnv("R2_ENDPOINT", "not-a-url");

    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(import("../../src/env.js")).rejects.toThrow("Invalid environment variables");

    expect(consoleErrorSpy).toHaveBeenCalledExactlyOnceWith("Invalid environment variables:", {
      errors: [],
      properties: { R2_ENDPOINT: { errors: [expect.any(String)] } },
    });
    consoleErrorSpy.mockRestore();
  });

  it("defaults path-style addressing to off", async () => {
    vi.stubEnv("R2_FORCE_PATH_STYLE", undefined);

    const mod = await import("../../src/env.js");

    expect(mod.env.R2_FORCE_PATH_STYLE).toBe(false);
  });

  it("turns path-style addressing on for true", async () => {
    vi.stubEnv("R2_FORCE_PATH_STYLE", "true");

    const mod = await import("../../src/env.js");

    expect(mod.env.R2_FORCE_PATH_STYLE).toBe(true);
  });

  it.each([
    [
      "R2_ENDPOINT",
      "http://localhost:4566",
      "R2_ENDPOINT is test-only and not allowed in production",
    ],
    [
      "R2_FORCE_PATH_STYLE",
      "true",
      "R2_FORCE_PATH_STYLE=true is test-only and not allowed in production",
    ],
  ])("refuses to boot with %s set under NODE_ENV=production", async (name, value, message) => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("TURNSTILE_SECRET_KEY", "0x4AAAAAAAproductionTurnstileSecret");
    vi.stubEnv("E2E", "false");
    vi.stubEnv(name, value);
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(import("../../src/env.js")).rejects.toThrow("Invalid environment variables");

    expect(consoleErrorSpy).toHaveBeenCalledExactlyOnceWith("Invalid environment variables:", {
      errors: [],
      properties: { [name]: { errors: [message] } },
    });
    consoleErrorSpy.mockRestore();
  });

  it("rejects a path-style value that is not true or false, rather than reading it as on", async () => {
    vi.stubEnv("R2_FORCE_PATH_STYLE", "1");

    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(import("../../src/env.js")).rejects.toThrow("Invalid environment variables");

    expect(consoleErrorSpy).toHaveBeenCalledExactlyOnceWith("Invalid environment variables:", {
      errors: [],
      properties: { R2_FORCE_PATH_STYLE: { errors: [expect.any(String)] } },
    });
    consoleErrorSpy.mockRestore();
  });
});
