import { describe, expect, it } from "vitest";
import { collectUsage } from "../../../src/engine/usage.js";

describe("collectUsage", () => {
  it("adds up the units and cost of every recorded call", async () => {
    const usage = collectUsage("context_dev", "reddit.poll");

    expect(usage.total()).toEqual({
      provider: "context_dev",
      operation: "reddit.poll",
      units: 0,
      costMicros: 0,
    });

    await usage.record({
      provider: "context_dev",
      operation: "search",
      units: 1,
      costMicros: 2000,
    });
    await usage.record({
      provider: "context_dev",
      operation: "scrape",
      units: 4,
      costMicros: 8000,
    });

    expect(usage.total()).toEqual({
      provider: "context_dev",
      operation: "reddit.poll",
      units: 5,
      costMicros: 10_000,
    });
  });
});
