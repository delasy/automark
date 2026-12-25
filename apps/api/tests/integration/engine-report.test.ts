import { prisma, type SignalSource } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { ToolResult } from "../../src/engine/tools/define-tool.js";
import { getReportTool } from "../../src/engine/tools/get-report.tool.js";
import { type LeadSeed, seedLead } from "../helpers/engine-leads.js";
import { resetEngine, seedSubscriber, type Subscriber } from "../helpers/engine-source.js";

const NOTHING = {
  found: 0,
  contacted: 0,
  replied: 0,
  meetings: 0,
  won: 0,
  rejected: 0,
  reply_rate: null,
};

async function getReport({ organizationId }: Subscriber, input: object = {}): Promise<ToolResult> {
  return getReportTool.call({ organizationId, role: "owner", userId: "user-1" }, input);
}

async function seedQuery(source: SignalSource, spec: object): Promise<string> {
  const { id } = await prisma.signalQuery.create({
    data: {
      fingerprint: randomUUID(),
      source,
      kind: "asking",
      spec,
      intervalMinutes: 180,
      nextRunAt: new Date(),
      signalCount: 777,
      leadCount: 777,
    },
  });

  return id;
}

async function seedLeads(product: Subscriber, count: number, seed: LeadSeed): Promise<void> {
  for (let index = 0; index < count; index += 1) {
    await seedLead(product, seed);
  }
}

beforeEach(resetEngine);

afterAll(async () => {
  await resetEngine();
  await prisma.$disconnect();
});

describe("get_report on D1 (integration)", () => {
  it("shows what leads to replies by signal, search and channel, with the messages sent", async () => {
    const product = await seedSubscriber("acme");
    const phraseId = await seedQuery("reddit", {
      type: "phrase",
      phrase: "alternative to rival",
    });
    const competitorId = await seedQuery("linkedin", {
      type: "competitor",
      domain: "rival.example",
      linkedinUrl: "https://linkedin.com/company/rival",
    });
    const engaging = {
      grade: { kind: "engaging", queryId: competitorId },
      signal: { source: "linkedin" },
    } as const;
    const asking = { grade: { kind: "asking", queryId: phraseId } } as const;
    const won = await seedLead(product, {
      ...engaging,
      lead: { status: "won", sentChannel: "direct", sentText: "x".repeat(501) },
    });
    const meeting = await seedLead(product, {
      ...engaging,
      lead: {
        status: "meeting",
        sentText: "A yes is enough.",
        statusChangedAt: new Date(won.statusChangedAt.getTime() + time.ONE_MINUTE),
      },
    });
    await seedLead(product, { ...engaging, lead: { status: "contacted" } });
    await seedLeads(product, 6, {
      ...asking,
      lead: { status: "contacted", sentChannel: "reply", sentText: "Our reply" },
    });
    await seedLead(product, {
      ...asking,
      lead: { status: "rejected", sentChannel: "email", rejectionReason: "An agency" },
    });
    await seedLeads(product, 2, asking);
    await seedLead(await seedSubscriber("rival"), { ...asking, lead: { status: "won" } });
    const linkedin = {
      source: "linkedin",
      found: 3,
      contacted: 3,
      replied: 2,
      meetings: 2,
      won: 1,
      rejected: 0,
      reply_rate: 67,
    };
    const reddit = {
      ...NOTHING,
      source: "reddit",
      found: 9,
      contacted: 7,
      rejected: 1,
      reply_rate: 0,
    };
    const unanswered = { replied: 0, meetings: 0, won: 0, reply_rate: 0 };

    await expect(getReport(product)).resolves.toEqual({
      days: 30,
      totals: {
        found: 12,
        contacted: 10,
        replied: 2,
        meetings: 2,
        won: 1,
        rejected: 1,
        reply_rate: 20,
      },
      by_signal: [
        { ...linkedin, kind: "engaging" },
        { ...reddit, kind: "asking" },
      ],
      by_search: [
        { ...linkedin, search: "people engaging with rival.example" },
        { ...reddit, search: "alternative to rival" },
      ],
      by_channel: [
        { channel: "unknown", contacted: 2, replied: 1, meetings: 1, won: 0, reply_rate: 50 },
        { channel: "direct", contacted: 1, replied: 1, meetings: 1, won: 1, reply_rate: 100 },
        { ...unanswered, channel: "reply", contacted: 6 },
        { ...unanswered, channel: "email", contacted: 1 },
      ],
      messages_with_reply: [
        { lead_id: meeting.id, channel: "unknown", text: "A yes is enough." },
        { lead_id: won.id, channel: "direct", text: "x".repeat(500) },
      ],
      messages_without_reply: Array.from({ length: 5 }, () => ({
        lead_id: expect.any(String),
        channel: "reply",
        text: "Our reply",
      })),
      next_step: expect.stringMatching(/get replies.*update_tracking.*update_template/),
    });
  });

  it("names the searches for new roles and open jobs", async () => {
    const product = await seedSubscriber("acme");
    const people = {
      type: "people",
      productId: product.id,
      titles: [],
      industries: [],
      companySizes: [],
      locations: [],
    } as const;
    const kinds = [
      await seedQuery("linkedin", { ...people, event: "job_change" }),
      await seedQuery("linkedin", { ...people, event: "decision_maker" }),
      await seedQuery("linkedin", {
        type: "jobs",
        productId: product.id,
        search: "buyer",
        location: null,
      }),
    ];

    for (const queryId of kinds) {
      await seedLead(product, { grade: { queryId } });
    }

    const { by_search: searches } = await getReport(product);
    expect(searches).toHaveLength(3);
    expect(searches).toEqual(
      expect.arrayContaining(
        ["people in a new role", "new decision-makers", "companies hiring: buyer"].map((search) =>
          expect.objectContaining({ search }),
        ),
      ),
    );
  });

  it("names the search that watches who starts following a competitor", async () => {
    const product = await seedSubscriber("acme");
    const queryId = await seedQuery("x", {
      type: "followers",
      domain: "rival.example",
      xHandle: "rival",
    });
    await seedLead(product, { grade: { kind: "engaging", queryId }, signal: { source: "x" } });

    await expect(getReport(product)).resolves.toMatchObject({
      by_signal: [{ source: "x", kind: "engaging", found: 1 }],
      by_search: [{ source: "x", search: "new X followers of rival.example", found: 1 }],
    });
  });

  it.each([
    {
      search: "people engaging with your own LinkedIn posts",
      source: "linkedin",
      spec: { type: "own_posts", linkedinUrl: "https://linkedin.com/in/ada" },
    },
    {
      search: "followers of your company page on LinkedIn",
      source: "linkedin",
      spec: { type: "own_page_followers", linkedinUrl: "https://linkedin.com/company/acme" },
    },
    {
      search: "replies to and mentions of @acme on X",
      source: "x",
      spec: { type: "own_mentions", xHandle: "acme" },
    },
    {
      search: "new X followers of @acme",
      source: "x",
      spec: { type: "own_followers", xHandle: "acme" },
    },
  ] as const)("names the search for $search", async ({ search, source, spec }) => {
    const product = await seedSubscriber("acme");
    const queryId = await seedQuery(source, { ...spec, productId: product.id });
    await seedLead(product, { grade: { kind: "engaging_own", queryId }, signal: { source } });

    await expect(getReport(product)).resolves.toMatchObject({
      by_signal: [{ source, kind: "engaging_own", found: 1 }],
      by_search: [{ source, search, found: 1 }],
    });
  });

  it("says that it is too early to compare below 10 contacted leads", async () => {
    const product = await seedSubscriber("acme");
    await seedLeads(product, 9, { lead: { status: "contacted" } });
    await seedLead(product, { lead: { status: "ready" } });

    await expect(getReport(product)).resolves.toMatchObject({
      totals: { found: 10, contacted: 9, reply_rate: 0 },
      next_step: expect.stringMatching(/too early to compare.*list_leads/),
    });
  });

  it("covers the leads found in the days asked for", async () => {
    const product = await seedSubscriber("acme");
    await seedLead(product, { lead: { createdAt: new Date(Date.now() - 31 * time.ONE_DAY) } });

    await expect(getReport(product)).resolves.toEqual({
      days: 30,
      totals: NOTHING,
      by_signal: [],
      by_search: [],
      by_channel: [],
      messages_with_reply: [],
      messages_without_reply: [],
      next_step: expect.stringMatching(/list_leads.*more days/),
    });
    await expect(getReport(product, { days: 32 })).resolves.toMatchObject({
      days: 32,
      totals: { ...NOTHING, found: 1 },
    });
  });

  it("covers one product when asked, and does not find another organization's", async () => {
    const product = await seedSubscriber("acme");
    const rival = await seedSubscriber("rival");
    await seedLead(product);
    const notFound = { code: "not_found", message: expect.stringContaining("get_product") };

    await expect(getReport(product, { product_id: product.id })).resolves.toMatchObject({
      totals: { found: 1 },
    });
    await expect(getReport(product, { product_id: rival.id })).rejects.toMatchObject(notFound);
    await expect(getReport(product, { product_id: "unknown" })).rejects.toMatchObject(notFound);
  });
});
