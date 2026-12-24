import { describe, expect, it, vi } from "vitest";
import type { SignalSourceModule } from "../../../../src/engine/sources/adapter.js";
import { createSignalSources } from "../../../../src/engine/sources/registry.js";

vi.hoisted(() => {
  process.env.CONTEXT_DEV_API_KEY = "context-test-key";
});

const redditModule: SignalSourceModule = { adapter: { source: "reddit", poll: vi.fn() } };
const loadX = vi.fn();

const sources = createSignalSources({
  x: { secrets: ["CONTEXT_DEV_API_KEY", "SOCIALDATA_API_KEY"], load: loadX },
  reddit: { secrets: ["CONTEXT_DEV_API_KEY"], load: async () => redditModule },
});

describe("createSignalSources", () => {
  it("enables a registered source once all its secrets are set", () => {
    expect(sources.enabled()).toEqual(["reddit"]);
    expect(sources.off()).toEqual([{ source: "x", missing: ["SOCIALDATA_API_KEY"] }]);
  });

  it("loads only an enabled source", async () => {
    await expect(sources.load("reddit")).resolves.toBe(redditModule);
    await expect(sources.load("x")).resolves.toBeNull();
    await expect(sources.load("web")).resolves.toBeNull();
    expect(loadX).not.toHaveBeenCalled();
  });
});
