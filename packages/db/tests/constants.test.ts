import { describe, expect, it } from "vitest";
import { ONBOARDING_TEST_USER, TEST_USERS } from "../src/constants.js";

const poolEmails: readonly string[] = TEST_USERS.map((user) => user.email);

describe("TEST_USERS pool", () => {
  it("keeps every pool email unique, so no two workers sign in as the same account", () => {
    expect(new Set(poolEmails).size).toBe(TEST_USERS.length);
  });

  it("keeps the onboarding user out of the pool, so no worker drives it", () => {
    expect(poolEmails).not.toContain(ONBOARDING_TEST_USER.email);
  });
});
