import { prisma } from "@huglead/db";
import type { LookupAddress } from "node:dns";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import type { Tool } from "../../src/engine/tools/define-tool.js";
import { getStarted } from "../../src/engine/tools/get-started.tool.js";
import { loadTools } from "../../src/engine/tools/registry.js";
import { callTool } from "../../src/mcp/call-tool.js";
import { sentJobs } from "../helpers/cloudflare-workers.js";
import { resetEngine } from "../helpers/engine-source.js";
import {
  endPlan,
  type OrganizationRoster,
  removeSeededOrganizations,
  seedPaidOrganization,
} from "../helpers/organization-roster.js";
import type { SessionTestUser } from "../helpers/session-client.js";
import {
  seedToolWorkspace,
  toolInputs,
  type ToolWorkspace,
  workspaceRows,
} from "../helpers/tool-workspace.js";
import { mayDoOnTheWeb, type Role, webCounterparts } from "../helpers/web-roles.js";

vi.mock("node:dns/promises", () => ({
  lookup: async (): Promise<LookupAddress[]> => [{ address: "203.0.113.10", family: 4 }],
}));

const ROLES = ["owner", "admin", "member"] as const satisfies readonly Role[];
const ADMIN_NEEDED = /needs an owner or admin/u;

const ContentSchema = z.tuple([z.object({ text: z.string() })]);
const AnswerSchema = z.looseObject({ next_step: z.string().min(1) });

const tools = await loadTools();

let theirs: OrganizationRoster;
let workspace: ToolWorkspace;

async function ask({ email, id }: SessionTestUser, tool: Tool, extra: object = {}) {
  const inputs = new Map<string, object>(Object.entries(toolInputs(workspace)));
  const caller = {
    ipAddress: "203.0.113.10",
    user: { email, emailVerified: true, id, name: "Roster User" },
  };
  const { content, isError = false } = await callTool(tool, caller, {
    ...inputs.get(tool.name),
    ...extra,
  });

  return { isError, text: ContentSchema.parse(content)[0].text };
}

async function expectNothingDone(work: () => Promise<void>): Promise<void> {
  const before = await workspaceRows(workspace);

  await work();

  await expect(workspaceRows(workspace)).resolves.toEqual(before);
  expect(sentJobs).toEqual([]);
}

beforeEach(async () => {
  await resetEngine();
  await removeSeededOrganizations();
  theirs = await seedPaidOrganization();
  workspace = await seedToolWorkspace(theirs.organizationId, "Acme", "https://acme.example", [
    "acme.example",
  ]);
  sentJobs.length = 0;
});

afterAll(async () => {
  await resetEngine();
  await removeSeededOrganizations();
  await prisma.$disconnect();
});

describe("who may use which tool in a paying organization (integration)", () => {
  it("knows what each tool does on the website", () => {
    expect(Object.keys(webCounterparts).toSorted()).toEqual(
      tools.map(({ name }) => name).toSorted(),
    );
  });

  it.each(ROLES)("lets the %s do with every tool what they may do on the website", async (role) => {
    const refused = tools.filter(({ name }) => !mayDoOnTheWeb(name, role));

    await expectNothingDone(async () => {
      for (const tool of refused) {
        expect([tool.name, await ask(theirs[role], tool)]).toEqual([
          tool.name,
          { isError: true, text: expect.stringMatching(ADMIN_NEEDED) },
        ]);
      }
    });

    for (const tool of tools.filter((each) => !refused.includes(each))) {
      expect([tool.name, await ask(theirs[role], tool)]).toEqual([
        tool.name,
        { isError: false, text: expect.not.stringMatching(ADMIN_NEEDED) },
      ]);
    }
  });

  it("says in the description of a tool that it needs an owner or admin", () => {
    for (const { description, name } of tools) {
      expect([name, description.includes("Only an owner or admin")]).toEqual([
        name,
        !mayDoOnTheWeb(name, "member"),
      ]);
    }
  });

  it.each(ROLES)("tells the assistant of the %s which role that is", async (role) => {
    const { text } = await ask(theirs[role], getStarted);

    expect(JSON.parse(text)).toMatchObject({ plan: "active", role });
  });

  it("refuses a member before it looks at what they sent", async () => {
    for (const tool of tools.filter(({ name }) => !mayDoOnTheWeb(name, "member"))) {
      const { text } = await ask(theirs.member, tool, { product_id: "unknown", channel: 7 });
      expect([tool.name, text]).toEqual([tool.name, expect.stringMatching(ADMIN_NEEDED)]);
    }
  });

  it("knows nothing of the organization when a stranger asks, whichever tool", async () => {
    const { owner: stranger } = await seedPaidOrganization();
    const { slug } = await prisma.organization.findUniqueOrThrow({
      where: { id: theirs.organizationId },
    });

    await expectNothingDone(async () => {
      for (const tool of tools) {
        const { isError, text } = await ask(stranger, tool, { organization: slug });

        expect([tool.name, isError, AnswerSchema.parse(JSON.parse(text))]).toMatchObject([
          tool.name,
          false,
          { status: "unknown_organization" },
        ]);
        expect(text).not.toContain("Acme");
      }
    });
  });

  it("sends only the owner to the checkout once the plan has ended", async () => {
    await endPlan(theirs);

    await expectNothingDone(async () => {
      for (const role of ROLES) {
        for (const tool of tools) {
          const { text } = await ask(theirs[role], tool);
          const answer = AnswerSchema.parse(JSON.parse(text));

          expect([tool.name, answer]).toEqual([
            tool.name,
            role === "owner"
              ? { plan: "none", checkout_url: expect.any(String), next_step: expect.any(String) }
              : { plan: "none", next_step: expect.stringContaining("Only the owner") },
          ]);
        }
      }
    });
  });
});
