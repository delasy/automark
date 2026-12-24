import { describe, expect, it } from "vitest";
import { resolveOnboardingSetup } from "../../src/lib/onboarding-setup";

describe("resolveOnboardingSetup", () => {
  const start = { confirming: false, editingAddress: false, hasAddress: false };

  it("asks for the address first and skips to payment once one is saved", () => {
    expect(resolveOnboardingSetup(start)).toBe("address");
    expect(resolveOnboardingSetup({ ...start, hasAddress: true })).toBe("payment");
  });

  it("goes back to the saved address while it is being edited", () => {
    expect(resolveOnboardingSetup({ ...start, editingAddress: true, hasAddress: true })).toBe(
      "address",
    );
  });

  it("never offers another payment while one is being confirmed", () => {
    for (const editingAddress of [false, true]) {
      for (const hasAddress of [false, true]) {
        expect(resolveOnboardingSetup({ confirming: true, editingAddress, hasAddress })).toBe(
          "confirming",
        );
      }
    }
  });
});
