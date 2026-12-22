import { afterEach, describe, expect, it, vi } from "vitest";
import { currentPagePath } from "../../src/lib/current-page-path";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("currentPagePath", () => {
  it("joins the page's path and query string", () => {
    vi.stubGlobal("window", {
      location: { pathname: "/automark/settings", search: "?tab=members" },
    });

    expect(currentPagePath()).toBe("/automark/settings?tab=members");
  });

  it("is just the path when the page has no query string", () => {
    vi.stubGlobal("window", { location: { pathname: "/pricing", search: "" } });

    expect(currentPagePath()).toBe("/pricing");
  });
});
