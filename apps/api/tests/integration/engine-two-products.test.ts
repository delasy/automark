import { prisma, type ProductStatus, repositories } from "@huglead/db";
import { emails, time } from "@huglead/shared/constants";
import type { LookupAddress } from "node:dns";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Tool, ToolOrganization, ToolResult } from "../../src/engine/tools/define-tool.js";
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

vi.mock("node:dns/promises", () => ({
  lookup: async (): Promise<LookupAddress[]> => [{ address: "203.0.113.10", family: 4 }],
}));

interface ToolCall {
  expected: Record<string, unknown>;
  input: Record<string, unknown>;
}

const tools = new Map((await loadTools()).map((tool) => [tool.name, tool]));

let owner: ToolOrganization;
let first: ToolWorkspace;
let second: ToolWorkspace;

function toolNamed(name: string): Tool {
  const tool = tools.get(name);

  if (tool === undefined) {
    throw new Error(`There is no tool named ${name}`);
  }

  return tool;
}

async function call(name: string, input: Record<string, unknown> = {}): Promise<ToolResult> {
  return toolNamed(name).call(owner, input);
}

async function allRows() {
  return { first: await workspaceRows(first), second: await workspaceRows(second) };
}

function callsFor(workspace: ToolWorkspace): Record<string, ToolCall> {
  const { leadId, phrase } = workspace;
  const { id, name } = workspace.product;
  const inputs = toolInputs(workspace);
  const both = [first, second].map(({ product }) =>
    expect.objectContaining({ product_id: product.id, name: product.name }),
  );

  return {
    get_started: { input: inputs.get_started, expected: { plan: "active", products: both } },
    manage_billing: { input: inputs.manage_billing, expected: { plan: "active" } },
    set_product: {
      input: inputs.set_product,
      expected: { status: "ready", product_id: id },
    },
    get_product: {
      input: inputs.get_product,
      expected: {
        status: "ready",
        product_id: id,
        watching: { phrases: [expect.objectContaining({ phrase })], competitors: [] },
      },
    },
    update_product: {
      input: inputs.update_product,
      expected: { product_id: id, profile: expect.objectContaining({ name, voice: "Calm" }) },
    },
    list_leads: {
      input: inputs.list_leads,
      expected: {
        status: "found",
        leads: [expect.objectContaining({ lead_id: leadId, product_id: id })],
      },
    },
    get_lead: {
      input: inputs.get_lead,
      expected: { lead_id: leadId, product_id: id, product_name: name },
    },
    get_templates: {
      input: inputs.get_templates,
      expected: {
        products: [
          expect.objectContaining({
            product_id: id,
            templates: [expect.anything(), expect.anything(), expect.anything()],
          }),
        ],
      },
    },
    update_template: {
      input: inputs.update_template,
      expected: {
        product_id: id,
        template: expect.objectContaining({ channel: "email", instructions: "Be brief." }),
      },
    },
    update_tracking: {
      input: inputs.update_tracking,
      expected: { product_id: id, skipped: [], watching: { phrases: [], competitors: [] } },
    },
    record_outcomes: {
      input: inputs.record_outcomes,
      expected: { results: [expect.objectContaining({ lead_id: leadId, result: "recorded" })] },
    },
    get_report: {
      input: inputs.get_report,
      expected: {
        totals: expect.objectContaining({ found: 1 }),
        by_search: [expect.objectContaining({ search: phrase, found: 1 })],
      },
    },
    get_playbook: { input: inputs.get_playbook, expected: {} },
  };
}

beforeEach(async () => {
  await resetEngine();
  await removeSeededOrganizations();
  const roster = await seedPaidOrganization();
  owner = { organizationId: roster.organizationId, userId: roster.owner.id };
  first = await seedToolWorkspace(owner.organizationId, "Acme", "https://acme.example", [
    "http://www.acme.example/?ref=ad",
    "ACME.example/",
  ]);
  second = await seedToolWorkspace(
    owner.organizationId,
    "Ledgerly",
    "https://www.ledgerly.example/studio",
    ["ledgerly.example/studio", "http://www.ledgerly.example/studio/#pricing"],
  );
  sentJobs.length = 0;
});

afterAll(async () => {
  await resetEngine();
  await removeSeededOrganizations();
  await prisma.$disconnect();
});

describe("an organization that already has two products (integration)", () => {
  it("answers every tool for either product, and leaves the other one as it was", async () => {
    for (const [asked, other] of [
      [first, second],
      [second, first],
    ] as const) {
      const calls = callsFor(asked);
      const untouched = await workspaceRows(other);

      expect(Object.keys(calls).toSorted()).toEqual([...tools.keys()].toSorted());

      for (const [name, { expected, input }] of Object.entries(calls)) {
        const answer = await call(name, input);

        expect([name, answer]).toEqual([
          name,
          expect.objectContaining({ ...expected, next_step: expect.any(String) }),
        ]);
      }

      await expect(workspaceRows(other)).resolves.toEqual(untouched);
    }
  });

  it("answers for each product by its own website, however it is written", async () => {
    const before = await allRows();

    for (const { product, spellings } of [first, second]) {
      for (const website of [product.url, ...spellings]) {
        await expect(call("set_product", { website })).resolves.toMatchObject({
          status: "ready",
          product_id: product.id,
        });
      }
    }

    await expect(allRows()).resolves.toEqual(before);
    expect(sentJobs).toEqual([]);
  });

  it("refuses a third website, names both products and changes nothing", async () => {
    const before = await allRows();

    for (const website of ["third.example", "ledgerly.example"]) {
      await expect(
        call("set_product", { website, description: "Something else." }),
      ).rejects.toMatchObject({
        code: "invalid_input",
        message: expect.stringMatching(
          new RegExp(
            `"Acme" and "Ledgerly".*nothing was added.*own organization.*own subscription.*${emails.support}`,
            "u",
          ),
        ),
      });
    }

    await expect(
      prisma.product.count({ where: { organizationId: owner.organizationId } }),
    ).resolves.toBe(2);
    await expect(allRows()).resolves.toEqual(before);
    expect(sentJobs).toEqual([]);
  });

  it("changes nothing with the tools that only read", async () => {
    const before = await allRows();

    for (const { hints, name } of tools.values()) {
      if (hints.readOnly) {
        for (const workspace of [first, second]) {
          await call(name, callsFor(workspace)[name]?.input);
        }
      }
    }

    await expect(allRows()).resolves.toEqual(before);
    expect(sentJobs).toEqual([]);
  });

  it("asks which product is meant, and changes neither", async () => {
    const before = await allRows();

    for (const [name, input] of [
      ["get_product", {}],
      ["update_product", { voice: "Calm" }],
      ["update_tracking", { remove_phrases: [first.phrase] }],
    ] as const) {
      await expect(call(name, input)).resolves.toMatchObject({
        status: "choose_product",
        products: [
          { id: first.product.id, name: "Acme", url: "https://acme.example" },
          { id: second.product.id, name: "Ledgerly", url: "https://www.ledgerly.example/studio" },
        ],
        next_step: expect.stringContaining("product_id"),
      });
    }

    await expect(allRows()).resolves.toEqual(before);
  });

  it("shows the leads, templates and report of both when no product is named", async () => {
    const before = await allRows();
    const ids = [first.product.id, second.product.id];
    const ofBoth = (field: string, values: readonly string[]) =>
      expect.arrayContaining(values.map((value) => expect.objectContaining({ [field]: value })));

    await expect(call("get_started")).resolves.toMatchObject({
      products: ids.map((id) => ({ product_id: id, status: "ready" })),
      leads_ready: 2,
      next_step: expect.stringContaining("list_leads"),
    });
    await expect(call("list_leads")).resolves.toMatchObject({
      leads: ofBoth("lead_id", [first.leadId, second.leadId]),
    });
    await expect(call("get_templates")).resolves.toMatchObject({
      products: ofBoth("product_id", ids),
    });
    await expect(call("get_report")).resolves.toMatchObject({
      totals: { found: 2 },
      by_search: ofBoth("search", [first.phrase, second.phrase]),
    });

    await expect(allRows()).resolves.toEqual(before);
  });

  it.each<{ age: number; state: string; status: ProductStatus }>([
    { state: "needs a description", age: 0, status: "needs_description" },
    { state: "has a stalled build", age: 10, status: "building" },
  ])(
    "starts the build again of whichever product $state, and leaves the other one alone",
    async ({ age, status }) => {
      for (const [stopped, other] of [
        [first, second],
        [second, first],
      ] as const) {
        const { id } = stopped.product;
        const updatedAt = new Date(Date.now() - age * time.ONE_MINUTE);
        await prisma.product.update({ where: { id }, data: { status, updatedAt } });
        const untouched = await workspaceRows(other);
        sentJobs.length = 0;

        await expect(call("set_product", { website: stopped.spellings[0] })).resolves.toMatchObject(
          { status: "working", product_id: id },
        );

        await expect(repositories.product.findById(id)).resolves.toMatchObject({
          status: "building",
          url: stopped.product.url,
          offer: stopped.product.offer,
        });
        expect(sentJobs).toEqual([{ type: "profile.build", productId: id }]);
        await expect(workspaceRows(other)).resolves.toEqual(untouched);
      }
    },
  );
});
