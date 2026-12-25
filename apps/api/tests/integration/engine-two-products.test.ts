import { prisma, type Product, type ProductStatus, repositories } from "@huglead/db";
import { emails, time } from "@huglead/shared/constants";
import type { LookupAddress } from "node:dns";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { subscribeProduct } from "../../src/engine/subscriptions.js";
import type { Tool, ToolResult, ToolTeam } from "../../src/engine/tools/define-tool.js";
import { loadTools } from "../../src/engine/tools/registry.js";
import { sentJobs } from "../helpers/cloudflare-workers.js";
import { seedLead, seedTemplates } from "../helpers/engine-leads.js";
import { phraseQuery, resetEngine } from "../helpers/engine-source.js";
import { removeSeededTeams, seedPaidTeam } from "../helpers/team-roster.js";

vi.mock("node:dns/promises", () => ({
  lookup: async (): Promise<LookupAddress[]> => [{ address: "203.0.113.10", family: 4 }],
}));

interface Workspace {
  leadId: string;
  phrase: string;
  product: Pick<Product, "id" | "name" | "offer" | "url">;
  spellings: readonly string[];
}

interface ToolCall {
  expected: Record<string, unknown>;
  input: Record<string, unknown>;
}

const tools = new Map((await loadTools()).map((tool) => [tool.name, tool]));

let owner: ToolTeam;
let first: Workspace;
let second: Workspace;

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

async function seedWorkspace(
  name: string,
  url: string,
  spellings: readonly string[],
): Promise<Workspace> {
  const phrase = `${name} alternatives`;
  const product = await prisma.product.create({
    data: {
      teamId: owner.teamId,
      name,
      url,
      status: "ready",
      offer: `What ${name} offers`,
      competitors: [],
      painPoints: [],
      exclusions: [],
    },
  });
  const { query } = await subscribeProduct(phraseQuery(product, phrase));
  await seedTemplates(product);
  const { id: leadId } = await seedLead(product, {
    grade: { queryId: query.id },
    lead: { status: "ready", channel: "reply" },
    signal: { text: `Looking for ${name}` },
  });

  return { leadId, phrase, product, spellings };
}

async function rowsOf({ leadId, product: { id: productId } }: Workspace) {
  const where = { productId };

  return {
    product: await repositories.product.findById(productId),
    searches: await prisma.productQuery.findMany({ where, orderBy: { queryId: "asc" } }),
    leads: await prisma.lead.findMany({ where, orderBy: { id: "asc" } }),
    grades: await prisma.signalGrade.findMany({ where, orderBy: { signalId: "asc" } }),
    events: await prisma.leadEvent.findMany({ where: { leadId }, orderBy: { id: "asc" } }),
    templates: await prisma.messageTemplate.findMany({ where, orderBy: { channel: "asc" } }),
  };
}

async function allRows() {
  return { first: await rowsOf(first), second: await rowsOf(second) };
}

function callsFor({ leadId, phrase, product, spellings }: Workspace): Record<string, ToolCall> {
  const { id, name } = product;
  const both = [first, second].map((workspace) =>
    expect.objectContaining({ product_id: workspace.product.id, name: workspace.product.name }),
  );

  return {
    get_started: { input: {}, expected: { plan: "active", products: both } },
    manage_billing: { input: {}, expected: { plan: "active" } },
    set_product: {
      input: { website: spellings[0], description: "Reminds late payers." },
      expected: { status: "ready", product_id: id },
    },
    get_product: {
      input: { product_id: id },
      expected: {
        status: "ready",
        product_id: id,
        watching: { phrases: [expect.objectContaining({ phrase })], competitors: [] },
      },
    },
    update_product: {
      input: { product_id: id, voice: "Calm" },
      expected: { product_id: id, profile: expect.objectContaining({ name, voice: "Calm" }) },
    },
    list_leads: {
      input: { product_id: id },
      expected: {
        status: "found",
        leads: [expect.objectContaining({ lead_id: leadId, product_id: id })],
      },
    },
    get_lead: {
      input: { lead_id: leadId },
      expected: { lead_id: leadId, product_id: id, product_name: name },
    },
    get_templates: {
      input: { product_id: id },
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
      input: { product_id: id, channel: "email", instructions: "Be brief." },
      expected: {
        product_id: id,
        template: expect.objectContaining({ channel: "email", instructions: "Be brief." }),
      },
    },
    update_tracking: {
      input: { product_id: id, remove_phrases: [phrase] },
      expected: { product_id: id, skipped: [], watching: { phrases: [], competitors: [] } },
    },
    record_outcomes: {
      input: { outcomes: [{ lead_id: leadId, outcome: "contacted" }] },
      expected: { results: [expect.objectContaining({ lead_id: leadId, result: "recorded" })] },
    },
    get_report: {
      input: { product_id: id },
      expected: {
        totals: expect.objectContaining({ found: 1 }),
        by_search: [expect.objectContaining({ search: phrase, found: 1 })],
      },
    },
    get_playbook: { input: { topic: "reply" }, expected: {} },
  };
}

beforeEach(async () => {
  await resetEngine();
  await removeSeededTeams();
  const roster = await seedPaidTeam();
  owner = { teamId: roster.teamId, userId: roster.owner.id };
  first = await seedWorkspace("Acme", "https://acme.example", [
    "http://www.acme.example/?ref=ad",
    "ACME.example/",
  ]);
  second = await seedWorkspace("Ledgerly", "https://www.ledgerly.example/studio", [
    "ledgerly.example/studio",
    "http://www.ledgerly.example/studio/#pricing",
  ]);
  sentJobs.length = 0;
});

afterAll(async () => {
  await resetEngine();
  await removeSeededTeams();
  await prisma.$disconnect();
});

describe("a team that already has two products (integration)", () => {
  it("answers every tool for either product, and leaves the other one as it was", async () => {
    for (const [asked, other] of [
      [first, second],
      [second, first],
    ] as const) {
      const calls = callsFor(asked);
      const untouched = await rowsOf(other);

      expect(Object.keys(calls).toSorted()).toEqual([...tools.keys()].toSorted());

      for (const [name, { expected, input }] of Object.entries(calls)) {
        const answer = await call(name, input);

        expect([name, answer]).toEqual([
          name,
          expect.objectContaining({ ...expected, next_step: expect.any(String) }),
        ]);
      }

      await expect(rowsOf(other)).resolves.toEqual(untouched);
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

    await expect(prisma.product.count({ where: { teamId: owner.teamId } })).resolves.toBe(2);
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
        const untouched = await rowsOf(other);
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
        await expect(rowsOf(other)).resolves.toEqual(untouched);
      }
    },
  );
});
