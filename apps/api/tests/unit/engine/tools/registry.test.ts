import { describe, expect, it } from "vitest";
import * as z from "zod";
import { defineTool, type Tool } from "../../../../src/engine/tools/define-tool.js";
import { loadTools, toolLoaders } from "../../../../src/engine/tools/registry.js";

function toolNamed(name: string): Tool {
  return defineTool({
    name,
    title: name,
    description: name,
    input: z.object({ [name]: z.string() }),
    hints: { readOnly: true, destructive: false },
    requiresPlan: true,
    handler: async () => ({ next_step: "Nothing to do." }),
  });
}

const first = toolNamed("first");
const second = toolNamed("second");

describe("loadTools", () => {
  it("returns the tools in registry order, whichever loads first", async () => {
    const slow = Promise.withResolvers<Tool>();
    const loading = loadTools([
      () => slow.promise,
      async () => {
        slow.resolve(first);
        return second;
      },
    ]);

    await expect(loading).resolves.toEqual([first, second]);
  });

  it("fails when two tools share a name", async () => {
    await expect(
      loadTools([async () => first, async () => second, async () => toolNamed("first")]),
    ).rejects.toThrow('"first"');
  });

  it("loads every registered tool", async () => {
    await expect(loadTools()).resolves.toHaveLength(toolLoaders.length);
  });
});
