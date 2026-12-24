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

const LEAD_TOOLS = [
  ["list_leads", "List leads", true, false],
  ["get_lead", "Get one lead", true, false],
  ["get_templates", "Get the message templates", true, false],
  ["update_template", "Change a message template", false, true],
  ["record_outcomes", "Record what happened", false, false],
  ["get_report", "See what works", true, false],
  ["get_playbook", "How to send, or schedule a daily run", true, false],
] as const;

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

  it("has the seven lead tools, each with a title, a description, honest hints and the paywall", async () => {
    const tools = new Map((await loadTools()).map((tool) => [tool.name, tool]));

    for (const [name, title, readOnly, destructive] of LEAD_TOOLS) {
      expect(tools.get(name)).toMatchObject({
        title,
        description: expect.stringMatching(/\S/),
        hints: { readOnly, destructive },
        requiresPlan: true,
      });
    }
  });
});
