import { prisma } from "@huglead/db";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as z from "zod";
import { type Tool, ToolError, type ToolOrganization } from "../../src/engine/tools/define-tool.js";
import { loadTools } from "../../src/engine/tools/registry.js";
import { sentJobs } from "../helpers/cloudflare-workers.js";
import { resetEngine } from "../helpers/engine-source.js";
import { removeSeededOrganizations, seedPaidOrganization } from "../helpers/organization-roster.js";
import {
  seedToolWorkspace,
  toolInputs,
  type ToolWorkspace,
  workspaceRows,
} from "../helpers/tool-workspace.js";

const ID_FIELD = /"((?:product|lead)_ids?)":\{/gu;

const checks = (await loadTools()).flatMap((tool) =>
  idFieldsOf(tool).map((field) => ({ field, name: tool.name, tool })),
);

let owner: ToolOrganization;
let mine: ToolWorkspace;
let theirs: ToolWorkspace;

function idFieldsOf({ input }: Tool): string[] {
  const schema = JSON.stringify(z.toJSONSchema(input, { io: "input", unrepresentable: "any" }));

  return [...new Set(Array.from(schema.matchAll(ID_FIELD), ([, field = ""]) => field))];
}

function inputWith({ name }: Tool, field: string, id: string): unknown {
  const input = JSON.stringify(new Map(Object.entries(toolInputs(mine))).get(name) ?? {});

  if (!input.includes(`"${field}":`)) {
    throw new Error(
      `Add an input with ${field} for ${name} to toolInputs in tests/helpers/tool-workspace.ts`,
    );
  }

  return JSON.parse(input, (key, value: unknown) => {
    if (key !== field) {
      return value;
    }

    return Array.isArray(value) ? [id] : id;
  });
}

async function answerFor(tool: Tool, field: string, id: string): Promise<string> {
  try {
    const answer = await tool.call(owner, inputWith(tool, field, id));
    return JSON.stringify(answer).replaceAll(id, "the id");
  } catch (err) {
    if (err instanceof ToolError) {
      return JSON.stringify({ code: err.code, message: err.message }).replaceAll(id, "the id");
    }

    throw err;
  }
}

async function allRows() {
  return { mine: await workspaceRows(mine), theirs: await workspaceRows(theirs) };
}

beforeAll(async () => {
  await resetEngine();
  const [organization, other] = await Promise.all([seedPaidOrganization(), seedPaidOrganization()]);
  owner = {
    organizationId: organization.organizationId,
    role: "owner",
    userId: organization.owner.id,
  };
  mine = await seedToolWorkspace(organization.organizationId, "Acme", "https://acme.example", [
    "acme.example",
  ]);
  theirs = await seedToolWorkspace(other.organizationId, "Ledgerly", "https://ledgerly.example", [
    "ledgerly.example",
  ]);
  sentJobs.length = 0;
});

afterAll(async () => {
  await resetEngine();
  await removeSeededOrganizations();
  await prisma.$disconnect();
});

describe("tools that take an id (integration)", () => {
  it("are found by an id that is required, optional or inside a list", () => {
    expect(checks.map(({ field, name }) => `${name} ${field}`)).toEqual(
      expect.arrayContaining([
        "get_lead lead_id",
        "list_leads product_id",
        "record_outcomes lead_id",
      ]),
    );
  });

  it.each(checks)(
    "$name answers a $field of another organization as one that does not exist, and changes nothing",
    async ({ field, tool }) => {
      const before = await allRows();
      const foreignId = field.startsWith("lead") ? theirs.leadId : theirs.product.id;
      const answers = [];

      for (const id of [foreignId, randomUUID()]) {
        answers.push(await answerFor(tool, field, id));

        await expect(allRows()).resolves.toEqual(before);
        expect(sentJobs).toEqual([]);
      }

      const [foreign, unknown] = answers;
      expect(foreign).toBe(unknown);
      expect(foreign).toContain('"not_found"');
    },
  );
});
