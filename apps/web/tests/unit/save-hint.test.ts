import { describe, expect, it } from "vitest";
import { saveHint } from "../../src/lib/save-hint";

const READY = { status: "ready" } as const;
const UNKNOWN = { status: "needs_description" } as const;

describe("saveHint", () => {
  it("says what a new description or other pain points change", () => {
    expect(saveHint({ description: "New", painPoints: [] }, READY)).toMatch(/scoring.*10 minutes/u);
    expect(saveHint({ painPoints: [] }, READY)).toMatch(/^Huglead plans .*10 minutes/u);
  });

  it("says that a first description starts the search for leads", () => {
    expect(saveHint({ description: "New" }, UNKNOWN)).toContain("starts looking for leads");
    expect(saveHint({ painPoints: ["Late"] }, UNKNOWN)).toBeNull();
  });

  it("promises nothing without such a change, or while the product is paused", () => {
    expect(saveHint({}, READY)).toBeNull();
    expect(saveHint({ description: " " }, READY)).toBeNull();
    expect(saveHint({ description: "New" }, { status: "paused" })).toBeNull();
  });
});
