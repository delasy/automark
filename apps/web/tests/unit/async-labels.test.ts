import { describe, expect, it } from "vitest";
import { failedLabel } from "../../src/lib/async-labels";

describe("failedLabel", () => {
  it("says the action failed and offers a retry", () => {
    expect(failedLabel("save")).toBe("Couldn't save · retry");
  });
});
