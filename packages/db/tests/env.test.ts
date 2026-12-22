import { describe, expect, it } from "vitest";
import {
  anyRemoteD1VariableSet,
  databaseEnvSchema,
  missingRemoteD1Variables,
  REMOTE_D1_VARIABLES,
} from "../src/env.js";

describe("databaseEnvSchema", () => {
  it("uses local D1 when the remote credential tuple is absent or blank", () => {
    expect(databaseEnvSchema.safeParse({ NODE_ENV: "test" }).success).toBe(true);
    expect(
      databaseEnvSchema.safeParse({
        NODE_ENV: "test",
        CLOUDFLARE_ACCOUNT_ID: " ",
        CLOUDFLARE_D1_TOKEN: "",
        CLOUDFLARE_DATABASE_ID: "\t",
      }).success,
    ).toBe(true);
  });

  it("accepts remote D1 only when the complete credential tuple is present", () => {
    expect(
      databaseEnvSchema.safeParse({
        NODE_ENV: "test",
        CLOUDFLARE_ACCOUNT_ID: "account",
        CLOUDFLARE_D1_TOKEN: "token",
        CLOUDFLARE_DATABASE_ID: "database",
      }).success,
    ).toBe(true);
  });

  it.each([
    { CLOUDFLARE_ACCOUNT_ID: "account" },
    { CLOUDFLARE_D1_TOKEN: "token" },
    { CLOUDFLARE_DATABASE_ID: "database" },
    { CLOUDFLARE_ACCOUNT_ID: "account", CLOUDFLARE_D1_TOKEN: "token" },
    { CLOUDFLARE_ACCOUNT_ID: "account", CLOUDFLARE_DATABASE_ID: "database" },
    { CLOUDFLARE_D1_TOKEN: "token", CLOUDFLARE_DATABASE_ID: "database" },
  ])("rejects a partial remote D1 tuple: %o", (partial) => {
    const parsed = databaseEnvSchema.safeParse({ NODE_ENV: "test", ...partial });

    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues[0]?.message).toContain("must be set together");
    }
  });

  it("names the variables a partial remote D1 tuple is missing", () => {
    const parsed = databaseEnvSchema.safeParse({
      NODE_ENV: "test",
      CLOUDFLARE_D1_TOKEN: "token",
    });

    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues[0]?.message).toBe(
        "CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_DATABASE_ID missing; " +
          "CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_D1_TOKEN, CLOUDFLARE_DATABASE_ID must be set together",
      );
    }
  });
});

describe("missingRemoteD1Variables", () => {
  it("lists all three remote D1 variables when none is set", () => {
    expect(missingRemoteD1Variables({})).toEqual([...REMOTE_D1_VARIABLES]);
    expect(REMOTE_D1_VARIABLES).toEqual([
      "CLOUDFLARE_ACCOUNT_ID",
      "CLOUDFLARE_D1_TOKEN",
      "CLOUDFLARE_DATABASE_ID",
    ]);
  });

  it("lists only the ones that are unset, in a stable order", () => {
    expect(
      missingRemoteD1Variables({ CLOUDFLARE_D1_TOKEN: "token", CLOUDFLARE_DATABASE_ID: undefined }),
    ).toEqual(["CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_DATABASE_ID"]);
  });

  it("lists none when the full tuple is set", () => {
    expect(
      missingRemoteD1Variables({
        CLOUDFLARE_ACCOUNT_ID: "account",
        CLOUDFLARE_D1_TOKEN: "token",
        CLOUDFLARE_DATABASE_ID: "database",
      }),
    ).toEqual([]);
  });
});

describe("anyRemoteD1VariableSet", () => {
  it("is false when none of the remote D1 variables is set", () => {
    expect(anyRemoteD1VariableSet({})).toBe(false);
    expect(anyRemoteD1VariableSet({ CLOUDFLARE_D1_TOKEN: undefined })).toBe(false);
  });

  it.each(REMOTE_D1_VARIABLES)("is true when only %s is set", (name) => {
    expect(anyRemoteD1VariableSet({ [name]: "value" })).toBe(true);
  });
});
