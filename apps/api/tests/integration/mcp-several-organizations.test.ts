import { prisma, repositories } from "@huglead/db";
import { routes } from "@huglead/shared/constants";
import type { CallToolResult } from "@modelcontextprotocol/server";
import { randomUUID } from "node:crypto";
import type { LookupAddress } from "node:dns";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import type { ToolResult } from "../../src/engine/tools/define-tool.js";
import { loadTools } from "../../src/engine/tools/registry.js";
import { env } from "../../src/env.js";
import { callTool } from "../../src/mcp/call-tool.js";
import type { McpCaller } from "../../src/mcp/setup/setup-call.js";
import { sentJobs } from "../helpers/cloudflare-workers.js";
import { resetEngine } from "../helpers/engine-source.js";
import {
  endPlan,
  type OrganizationRoster,
  removeSeededOrganizations,
  seedPaidOrganization,
} from "../helpers/organization-roster.js";
import {
  seedToolWorkspace,
  toolInputs,
  type ToolName,
  type ToolWorkspace,
  workspaceRows,
} from "../helpers/tool-workspace.js";

vi.mock("node:dns/promises", () => ({
  lookup: async (): Promise<LookupAddress[]> => [{ address: "203.0.113.10", family: 4 }],
}));

interface OwnedWorkspace extends ToolWorkspace {
  organizationId: string;
  slug: string;
}

const TOOL_NAMES = [
  "get_started",
  "manage_billing",
  "set_product",
  "get_product",
  "update_product",
  "confirm_setup",
  "update_tracking",
  "list_leads",
  "get_lead",
  "get_templates",
  "update_template",
  "record_outcomes",
  "get_report",
  "get_playbook",
] as const satisfies readonly ToolName[];

const NAMING_A_LEAD: readonly ToolName[] = ["get_lead", "record_outcomes"];
const NAMING_A_PRODUCT: readonly ToolName[] = [
  "get_product",
  "update_product",
  "update_tracking",
  "list_leads",
  "get_templates",
  "update_template",
  "get_report",
];
const NAMING_NOTHING: readonly ToolName[] = [
  "get_started",
  "manage_billing",
  "set_product",
  "confirm_setup",
];
const NAMING_AN_ID = [...NAMING_A_PRODUCT, ...NAMING_A_LEAD];
const NOT_FOUND: CallToolResult = { content: [{ type: "text", text: "not found" }], isError: true };

const AnswerSchema = z.looseObject({ next_step: z.string().min(1) });
const ContentSchema = z.tuple([z.object({ text: z.string() })]);

const tools = new Map((await loadTools()).map((tool) => [tool.name, tool]));

let person: McpCaller["user"];
let acme: OwnedWorkspace;
let ledgerly: OwnedWorkspace;
let foreign: OwnedWorkspace;

async function reply(name: ToolName, input: object = {}): Promise<CallToolResult> {
  const tool = tools.get(name);

  if (tool === undefined) {
    throw new Error(`There is no tool named ${name}`);
  }

  return callTool(tool, { ipAddress: "203.0.113.10", user: person }, input);
}

async function answer(name: ToolName, input: object = {}): Promise<ToolResult> {
  const { content, isError } = await reply(name, input);
  const [{ text }] = ContentSchema.parse(content);
  expect([name, isError, text]).toEqual([name, undefined, expect.any(String)]);

  return AnswerSchema.parse(JSON.parse(text));
}

function withoutProductId(name: ToolName, workspace: ToolWorkspace): Record<string, unknown> {
  const input = Object.entries(toolInputs(workspace)[name]);
  const kept = name === "update_template" ? input : input.filter(([key]) => key !== "product_id");

  return Object.fromEntries(kept);
}

async function seedWorkspace(
  { organizationId }: OrganizationRoster,
  name: string,
): Promise<OwnedWorkspace> {
  const domain = `${name.toLowerCase()}.example`;
  const { slug } = await prisma.organization.findUniqueOrThrow({ where: { id: organizationId } });
  const workspace = await seedToolWorkspace(organizationId, name, `https://${domain}`, [domain]);

  return { ...workspace, organizationId, slug };
}

async function allRows() {
  return {
    acme: await workspaceRows(acme),
    ledgerly: await workspaceRows(ledgerly),
    foreign: await workspaceRows(foreign),
  };
}

function choiceOf({ product, slug }: OwnedWorkspace, plan: "active" | "none" = "active") {
  return {
    organization: slug,
    name: "Roster Organization",
    plan,
    product: { product_id: product.id, name: product.name, website: product.url },
  };
}

function bothChoices() {
  const choices = [choiceOf(acme), choiceOf(ledgerly)];

  return choices.toSorted((a, b) => a.organization.localeCompare(b.organization));
}

function listedIn({ organizations }: ToolResult) {
  return z
    .array(z.looseObject({ organization: z.string() }))
    .parse(organizations)
    .toSorted((a, b) => a.organization.localeCompare(b.organization));
}

function expectedAnswer(name: ToolName, workspace: OwnedWorkspace): Record<string, unknown> {
  const { leadId, phrase, product, slug } = workspace;
  const { id, name: productName } = product;
  const answers: Record<ToolName, Record<string, unknown>> = {
    get_started: {
      plan: "active",
      products: [expect.objectContaining({ product_id: id, name: productName })],
      leads_ready: 1,
    },
    manage_billing: {
      plan: "active",
      billing_url: `${env.APP_URL}${routes.organizationBilling(slug)}`,
    },
    set_product: { status: "ready", product_id: id },
    get_product: {
      status: "ready",
      product_id: id,
      watching: { phrases: [expect.objectContaining({ phrase })], competitors: [] },
    },
    update_product: {
      product_id: id,
      profile: expect.objectContaining({ name: productName, voice: "Calm" }),
    },
    confirm_setup: { status: "finished" },
    update_tracking: { product_id: id, skipped: [], watching: { phrases: [], competitors: [] } },
    list_leads: {
      status: "found",
      leads: [expect.objectContaining({ lead_id: leadId, product_id: id })],
    },
    get_lead: { lead_id: leadId, product_id: id, product_name: productName },
    get_templates: { products: [expect.objectContaining({ product_id: id, name: productName })] },
    update_template: {
      product_id: id,
      template: expect.objectContaining({ channel: "email", instructions: "Be brief." }),
    },
    record_outcomes: {
      results: [expect.objectContaining({ lead_id: leadId, result: "recorded" })],
    },
    get_report: {
      totals: expect.objectContaining({ found: 1 }),
      by_search: [expect.objectContaining({ search: phrase, found: 1 })],
    },
    get_playbook: {},
  };

  return name === "get_playbook" ? answers[name] : { ...answers[name], organization: slug };
}

async function join(roster: OrganizationRoster): Promise<void> {
  await prisma.organizationMember.create({
    data: { organizationId: roster.organizationId, userId: person.id, role: "owner" },
  });
}

beforeEach(async () => {
  await resetEngine();
  await removeSeededOrganizations();
  const [first, second, other] = [
    await seedPaidOrganization(),
    await seedPaidOrganization(),
    await seedPaidOrganization(),
  ];
  person = { ...first.owner, emailVerified: true, name: "Roster User" };
  await join(second);
  acme = await seedWorkspace(first, "Acme");
  ledgerly = await seedWorkspace(second, "Ledgerly");
  foreign = await seedWorkspace(other, "Rival");
  sentJobs.length = 0;
});

afterAll(async () => {
  await resetEngine();
  await removeSeededOrganizations();
  await prisma.$disconnect();
});

describe("a person with two organizations, at every tool (integration)", () => {
  it("answers for the organization that is named, and leaves the other one alone", async () => {
    expect([...TOOL_NAMES].toSorted()).toEqual([...tools.keys()].toSorted());

    for (const [asked, other] of [
      [acme, ledgerly],
      [ledgerly, acme],
    ] as const) {
      const untouched = await workspaceRows(other);
      const organization = ` ${asked.slug.toUpperCase()} `;

      for (const name of TOOL_NAMES) {
        const input = { ...withoutProductId(name, asked), organization };
        expect([name, await answer(name, input)]).toMatchObject([
          name,
          expectedAnswer(name, asked),
        ]);
      }

      await expect(workspaceRows(other)).resolves.toEqual(untouched);
    }
  });

  it("finds the organization by the product or lead that is named", async () => {
    for (const workspace of [acme, ledgerly]) {
      for (const name of NAMING_AN_ID) {
        expect([name, await answer(name, toolInputs(workspace)[name])]).toMatchObject([
          name,
          expectedAnswer(name, workspace),
        ]);
      }
    }
  });

  it("finds nothing for a product or lead that does not exist", async () => {
    const product = { ...acme.product, id: randomUUID() };
    const inputs = toolInputs({ ...acme, leadId: randomUUID(), product });

    for (const name of NAMING_AN_ID) {
      expect([name, await reply(name, inputs[name])]).toEqual([name, NOT_FOUND]);
    }
  });

  it("asks which organization is meant when nothing tells, and does nothing", async () => {
    const before = await allRows();
    const asking = [...NAMING_A_PRODUCT, ...NAMING_NOTHING].filter(
      (name) => name !== "update_template",
    );

    for (const name of asking) {
      const question = await answer(name, withoutProductId(name, acme));

      expect(question).toEqual({
        status: "choose_organization",
        organizations: expect.any(Array),
        next_step: expect.stringMatching(new RegExp(`${name}.*\`organization\``, "u")),
      });
      expect(listedIn(question)).toEqual(bothChoices());
    }

    await expect(answer("get_playbook", { topic: "reply" })).resolves.not.toHaveProperty("status");
    await expect(allRows()).resolves.toEqual(before);
    expect(sentJobs).toEqual([]);
  });

  it("does not find in one organization what belongs to the other, and changes nothing", async () => {
    const before = await allRows();
    const organization = ledgerly.slug;

    for (const name of NAMING_AN_ID.filter((tool) => tool !== "record_outcomes")) {
      const input = { ...toolInputs(acme)[name], organization };
      expect([name, await reply(name, input)]).toEqual([name, NOT_FOUND]);
    }

    const { record_outcomes: outcomes, set_product: website } = toolInputs(acme);
    await expect(answer("record_outcomes", { ...outcomes, organization })).resolves.toMatchObject({
      results: [{ lead_id: acme.leadId, result: "not_found" }],
    });
    await expect(reply("set_product", { ...website, organization })).resolves.toMatchObject({
      isError: true,
      content: [{ text: expect.stringContaining('"Ledgerly"') }],
    });
    await expect(allRows()).resolves.toEqual(before);
    expect(sentJobs).toEqual([]);
  });

  it("treats an organization the person is not in as an unknown one, and changes nothing", async () => {
    const before = await allRows();

    for (const name of TOOL_NAMES) {
      const inputs = toolInputs(foreign)[name];
      const unknown = await answer(name, { ...inputs, organization: `gone-${randomUUID()}` });

      expect([name, unknown]).toMatchObject([name, { status: "unknown_organization" }]);
      expect(listedIn(unknown)).toEqual(bothChoices());

      for (const organization of [foreign.slug, foreign.organizationId]) {
        await expect(answer(name, { ...inputs, organization })).resolves.toEqual(unknown);
      }
    }

    for (const name of NAMING_AN_ID) {
      expect([name, await reply(name, toolInputs(foreign)[name])]).toEqual([name, NOT_FOUND]);
    }

    await expect(allRows()).resolves.toEqual(before);
    expect(sentJobs).toEqual([]);
  });
});

describe("a person with two organizations (integration)", () => {
  it("records outcomes of one organization per call, and nothing of a mixed one", async () => {
    const before = await allRows();
    const outcomes = [acme, ledgerly].map(({ leadId }) => ({
      lead_id: leadId,
      outcome: "contacted",
    }));

    const refusal = await reply("record_outcomes", { outcomes });

    expect(refusal.isError).toBe(true);

    for (const { slug } of [acme, ledgerly]) {
      expect(JSON.stringify(refusal.content)).toContain(slug);
    }

    await expect(allRows()).resolves.toEqual(before);

    await expect(
      answer("record_outcomes", {
        outcomes: [outcomes[0], { lead_id: "unknown", outcome: "contacted" }],
      }),
    ).resolves.toMatchObject({
      organization: acme.slug,
      results: [{ result: "recorded" }, { lead_id: "unknown", result: "not_found" }],
    });
  });

  it("gives the unpaid one its own checkout link, and keeps answering for the paid one", async () => {
    await endPlan(acme);
    const unpaid = {
      organization: acme.slug,
      plan: "none",
      checkout_url: `${env.APP_URL}${routes.onboardingOrganization(acme.organizationId)}`,
      next_step: expect.any(String),
    };
    const before = await allRows();

    for (const name of TOOL_NAMES.filter((tool) => tool !== "get_playbook")) {
      const input = { ...toolInputs(acme)[name], organization: acme.slug };
      expect([name, await answer(name, input)]).toEqual([name, unpaid]);
    }

    await expect(answer("get_lead", { lead_id: acme.leadId })).resolves.toEqual(unpaid);
    await expect(allRows()).resolves.toEqual(before);

    const question = await answer("list_leads");
    expect(listedIn(question)).toEqual(
      [choiceOf(acme, "none"), choiceOf(ledgerly)].toSorted((a, b) =>
        a.organization.localeCompare(b.organization),
      ),
    );
    await expect(answer("list_leads", { organization: ledgerly.slug })).resolves.toMatchObject(
      expectedAnswer("list_leads", ledgerly),
    );

    const topic = { topic: "reply" };
    const guide = await answer("get_playbook", { ...topic, organization: acme.slug });
    expect(guide).not.toHaveProperty("plan");
    await expect(answer("get_playbook", topic)).resolves.toEqual(guide);

    await endPlan(ledgerly);
    await expect(answer("get_playbook", topic)).resolves.toMatchObject({ plan: "none" });
  });

  it("sends the person to the checkout of the organization they own when neither has a plan", async () => {
    await endPlan(acme);
    await endPlan(ledgerly);

    for (const [own, joined] of [
      [acme, ledgerly],
      [ledgerly, acme],
    ] as const) {
      const memberships = [
        { organizationId: own.organizationId, role: "owner" },
        { organizationId: joined.organizationId, role: "member" },
      ] as const;

      for (const { organizationId, role } of memberships) {
        await prisma.organizationMember.updateMany({
          where: { organizationId, userId: person.id },
          data: { role },
        });
      }

      await expect(answer("get_playbook", { topic: "reply" })).resolves.toMatchObject({
        checkout_url: `${env.APP_URL}${routes.onboardingOrganization(own.organizationId)}`,
      });
    }
  });

  it("sends the person to the owner when they own neither and neither has a plan", async () => {
    await endPlan(acme);
    await endPlan(ledgerly);
    await prisma.organizationMember.updateMany({
      where: { userId: person.id },
      data: { role: "member" },
    });

    const playbook = await answer("get_playbook", { topic: "reply" });

    expect(playbook).toMatchObject({
      plan: "none",
      next_step: expect.stringContaining("Only the owner of this organization can pay"),
    });
    expect(playbook).not.toHaveProperty("checkout_url");
  });

  it("refuses an input the tool does not take before it looks for its leads", async () => {
    const lookUp = vi.spyOn(repositories.lead, "listOrganizationIds");
    const outcome = { lead_id: acme.leadId, outcome: "contacted" };

    for (const outcomes of [Array(51).fill(outcome), [outcome, { lead_id: acme.leadId }]]) {
      await expect(reply("record_outcomes", { outcomes })).resolves.toMatchObject({
        isError: true,
        content: [{ text: expect.stringContaining("outcomes") }],
      });
    }

    expect(lookUp).not.toHaveBeenCalled();
    lookUp.mockRestore();
  });

  it("refuses an organization that is not text, and changes nothing", async () => {
    const before = await allRows();

    for (const name of TOOL_NAMES) {
      const input = { ...toolInputs(acme)[name], organization: 7 };
      expect([name, await reply(name, input)]).toMatchObject([
        name,
        { isError: true, content: [{ text: expect.stringContaining("organization") }] },
      ]);
    }

    await expect(allRows()).resolves.toEqual(before);
  });

  it("lists an organization that has no product yet", async () => {
    await prisma.product.delete({ where: { id: ledgerly.product.id } });

    const question = await answer("list_leads");

    expect(listedIn(question)).toContainEqual({ ...choiceOf(ledgerly), product: null });
  });
});

describe("a person with one organization (integration)", () => {
  beforeEach(async () => {
    await prisma.organizationMember.deleteMany({
      where: { organizationId: ledgerly.organizationId, userId: person.id },
    });
  });

  it("is never asked which one, and gets the same answers whether it is named or not", async () => {
    for (const name of TOOL_NAMES) {
      const { organization: _slug, ...expected } = expectedAnswer(name, acme);
      const answered = await answer(name, withoutProductId(name, acme));

      expect(answered).toMatchObject(expected);
      expect(answered).not.toHaveProperty("organization");
    }

    await expect(answer("get_started", { organization: acme.slug })).resolves.toEqual(
      await answer("get_started"),
    );
  });

  it("is told when another organization is named", async () => {
    const question = await answer("list_leads", { organization: ledgerly.slug });

    expect(question).toMatchObject({ status: "unknown_organization" });
    expect(listedIn(question)).toEqual([choiceOf(acme)]);
  });
});
