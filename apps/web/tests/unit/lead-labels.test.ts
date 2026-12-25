import { describe, expect, it } from "vitest";
import { signalLabel } from "../../src/lib/lead-labels";

describe("signalLabel", () => {
  it("names the place of what a person wrote, and not of an event", () => {
    expect(signalLabel({ kind: "asking", source: "x" })).toBe("Asked on X");
    expect(signalLabel({ kind: "hiring", source: "linkedin" })).toBe("Hiring");
  });
});
