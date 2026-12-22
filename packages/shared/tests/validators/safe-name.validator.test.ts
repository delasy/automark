import { describe, expect, it } from "vitest";
import * as z from "zod";
import { refineSafeName } from "../../src/validators/safe-name.validator.js";

const schema = refineSafeName(z.string().trim().min(1).max(80));

describe("refineSafeName", () => {
  it("rejects a value containing angle brackets with the exact message", () => {
    const result = schema.safeParse("Bold <b>Name</b>");

    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.message)).toContain(
      "Cannot contain < or > characters",
    );
  });

  it("rejects a value containing a link with the exact message", () => {
    const result = schema.safeParse("Get free crypto at evil.com");

    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.message)).toContain("Cannot contain links");
  });

  it("reports both messages when a value violates both rules", () => {
    const result = schema.safeParse("<https://evil.com>");

    expect(result.success).toBe(false);
    const messages = result.error?.issues.map((issue) => issue.message);
    expect(messages).toContain("Cannot contain < or > characters");
    expect(messages).toContain("Cannot contain links");
  });

  it("accepts a clean value and preserves the base schema's trim without mutating it", () => {
    const result = schema.safeParse("  Dr. Smith  ");

    expect(result.success).toBe(true);
    expect(result.data).toBe("Dr. Smith");
  });

  it("rejects a ~256 KB dotted-label value quickly instead of stalling the event loop", () => {
    const payload = "a.".repeat(128 * 1024);
    const start = performance.now();
    const result = schema.safeParse(payload);
    const elapsedMs = performance.now() - start;

    expect(result.success).toBe(false);
    expect(elapsedMs).toBeLessThan(1000);
  }, 3000);
});
