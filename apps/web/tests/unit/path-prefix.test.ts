import { describe, expect, it } from "vitest";
import { hasPathPrefix } from "../../src/lib/path-prefix";

describe("hasPathPrefix", () => {
  it("matches a prefix itself and any path below it", () => {
    expect(hasPathPrefix("/account", ["/account"])).toBe(true);
    expect(hasPathPrefix("/account/security", ["/login", "/account"])).toBe(true);
  });

  it("ignores a path that only starts with the same letters", () => {
    expect(hasPathPrefix("/accounts", ["/account"])).toBe(false);
    expect(hasPathPrefix("/login", [])).toBe(false);
  });
});
