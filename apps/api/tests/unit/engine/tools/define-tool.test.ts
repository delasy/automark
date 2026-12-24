import { beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import {
  defineTool,
  type ToolResult,
  type ToolTeam,
} from "../../../../src/engine/tools/define-tool.js";

const team: ToolTeam = { teamId: "team-1", userId: "user-1" };
const answer: ToolResult = { leads: [], next_step: "Add a product first." };

const InputSchema = z.object({
  query: z.string().trim().min(3),
  filter: z.object({ minScore: z.int().default(70) }),
});

const handler =
  vi.fn<(team: ToolTeam, input: z.output<typeof InputSchema>) => Promise<ToolResult>>();

const tool = defineTool({
  name: "find_leads",
  title: "Find leads",
  description: "Finds leads.",
  input: InputSchema,
  hints: { readOnly: true, destructive: false },
  requiresPlan: true,
  handler,
});

beforeEach(() => {
  handler.mockReset().mockResolvedValue(answer);
});

describe("defineTool", () => {
  it("runs the handler with the team and the parsed input", async () => {
    await expect(tool.call(team, { query: "  crm ", filter: {} })).resolves.toBe(answer);

    expect(handler).toHaveBeenCalledExactlyOnceWith(team, {
      query: "crm",
      filter: { minScore: 70 },
    });
  });

  it("names every invalid field, but no received value, and never reaches the handler", async () => {
    const call = tool.call(team, { query: "zq", filter: { minScore: "private-value" } });

    await expect(call).rejects.toMatchObject({
      name: "ToolError",
      code: "invalid_input",
      message: expect.stringMatching(
        /^(?=.*\bquery\b)(?=.*\bfilter\.minScore\b)(?!.*(zq|private-value))/s,
      ),
    });
    expect(handler).not.toHaveBeenCalled();
  });

  it("rejects input that is not an object", async () => {
    await expect(tool.call(team, undefined)).rejects.toMatchObject({ code: "invalid_input" });
    expect(handler).not.toHaveBeenCalled();
  });
});
