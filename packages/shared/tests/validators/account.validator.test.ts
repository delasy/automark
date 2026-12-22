import { describe, expect, it } from "vitest";
import {
  LoginMethodBodySchema,
  UpdateProfileNameBodySchema,
} from "../../src/validators/account.validator.js";

describe("UpdateProfileNameBodySchema", () => {
  it("rejects a profile name containing a link", () => {
    const result = UpdateProfileNameBodySchema.safeParse({
      name: "Get free crypto at evil.com",
    });

    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.message)).toContain("Cannot contain links");
  });

  it("rejects a profile name containing angle brackets", () => {
    const result = UpdateProfileNameBodySchema.safeParse({ name: "<b>Alice</b>" });

    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.message)).toContain(
      "Cannot contain < or > characters",
    );
  });
});

describe("LoginMethodBodySchema", () => {
  it("accepts a return path on the site, query included", () => {
    const result = LoginMethodBodySchema.safeParse({
      email: "a@example.com",
      returnPath: "/account?email-changed=1",
    });

    expect(result.success).toBe(true);
    expect(result.data?.returnPath).toBe("/account?email-changed=1");
  });

  it("refuses a return path that leaves the site", () => {
    const result = LoginMethodBodySchema.safeParse({
      email: "a@example.com",
      returnPath: "//evil.example",
    });

    expect(result.success).toBe(false);
  });
});
