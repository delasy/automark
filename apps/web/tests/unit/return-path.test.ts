import { afterEach, describe, expect, it, vi } from "vitest";
import { currentReturnPath } from "../../src/lib/return-path";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("currentReturnPath", () => {
  it("reads a safe return path from the page URL", () => {
    vi.stubGlobal("window", { location: { search: "?next=%2Fsettings%2Fp1" } });
    expect(currentReturnPath()).toBe("/settings/p1");
  });

  it("drops an off-site or missing return path", () => {
    vi.stubGlobal("window", { location: { search: "?next=%2F%2Fevil.example" } });
    expect(currentReturnPath()).toBeNull();

    vi.stubGlobal("window", { location: { search: "" } });
    expect(currentReturnPath()).toBeNull();
  });
});
