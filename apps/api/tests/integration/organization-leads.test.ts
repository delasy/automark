import { errors, httpStatus, time } from "@huglead/shared/constants";
import {
  LeadCountResponseSchema,
  LeadListResponseSchema,
  LeadResponseSchema,
  type LeadActivity,
  type LeadStatus,
} from "@huglead/shared/dtos";
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sentJobs } from "../helpers/cloudflare-workers.js";
import {
  deliverDraft,
  seedLead,
  seedLeads,
  seedTemplates,
  written,
} from "../helpers/engine-leads.js";
import { resetEngine, type Subscriber } from "../helpers/engine-source.js";
import {
  endPlan,
  removeSeededOrganizations,
  seedPaidOrganization,
  type OrganizationRoster,
} from "../helpers/organization-roster.js";
import { sessionClient, type SessionTestUser } from "../helpers/session-client.js";

interface LeadCall {
  body?: object;
  method: "DELETE" | "GET" | "PUT";
  rest: string;
}

const { mockGetSession } = vi.hoisted(() => ({
  mockGetSession: vi.fn<() => Promise<unknown>>(),
}));

vi.mock("../../src/lib/auth.js", () => ({
  auth: {
    api: { getSession: async () => ({ headers: new Headers(), response: await mockGetSession() }) },
    handler: vi.fn(),
  },
}));

const { app } = await import("../../src/app.js");
const { prisma, repositories } = await import("@huglead/db");

const web = sessionClient(app, mockGetSession);
const PAGE_SIZE = 25;
const LEAD_CALLS: readonly LeadCall[] = [
  { method: "GET", rest: "" },
  { body: { channel: "direct" }, method: "PUT", rest: "/sent" },
  { body: { text: "My own words" }, method: "PUT", rest: "/sent" },
  { method: "DELETE", rest: "/sent" },
  { body: { reason: null }, method: "PUT", rest: "/rejection" },
  { method: "DELETE", rest: "/rejection" },
];
const NO_LEADS: Record<LeadStatus, number> = {
  new: 0,
  ready: 0,
  contacted: 0,
  replied: 0,
  meeting: 0,
  won: 0,
  rejected: 0,
  hidden: 0,
};

let organization: OrganizationRoster;
let stranger: OrganizationRoster;
let product: Subscriber;
let strangerProduct: Subscriber;

async function seedProduct({ organizationId }: OrganizationRoster): Promise<Subscriber> {
  return prisma.product.create({
    data: {
      organizationId,
      url: `https://${organizationId}.example`,
      name: "Acme",
      status: "ready",
      competitors: [],
      painPoints: [],
      exclusions: [],
    },
  });
}

function leadsPath({ organizationId }: OrganizationRoster, rest = ""): string {
  return `/organizations/${organizationId}/leads${rest}`;
}

async function readList(query = "", user: SessionTestUser = organization.member) {
  const response = await web(user, "GET", leadsPath(organization, query));
  expect(response.status).toBe(httpStatus.OK);

  return LeadListResponseSchema.parse(await response.json()).data;
}

async function readLead(leadId: string) {
  const response = await web(organization.member, "GET", leadsPath(organization, `/${leadId}`));
  expect(response.status).toBe(httpStatus.OK);

  return LeadResponseSchema.parse(await response.json()).data;
}

async function putSent(leadId: string, body: object, user = organization.member) {
  return web(user, "PUT", leadsPath(organization, `/${leadId}/sent`), body);
}

async function markSent(leadId: string, channel: string, user = organization.member) {
  return putSent(leadId, { channel }, user);
}

async function useTemplate(text: string) {
  const path = `/organizations/${organization.organizationId}/messages`;
  const response = await web(organization.admin, "PUT", path, { mode: "template", text });
  expect(response.status).toBe(httpStatus.OK);
}

async function changeRejection(leadId: string, reason: unknown, user = organization.member) {
  return web(user, "PUT", leadsPath(organization, `/${leadId}/rejection`), { reason });
}

async function undo(leadId: string, what: "rejection" | "sent", user = organization.member) {
  return web(user, "DELETE", leadsPath(organization, `/${leadId}/${what}`));
}

async function answeredLead(response: Response) {
  expect(response.status).toBe(httpStatus.OK);
  return LeadResponseSchema.parse(await response.json()).data;
}

async function eventsOf(leadId: string) {
  const events = await prisma.leadEvent.findMany({
    where: { leadId },
    orderBy: { createdAt: "asc" },
  });

  return events.map(({ type }) => type);
}

async function refusal(response: Response) {
  return { status: response.status, body: await response.json() };
}

function refused(status: number, message: string) {
  return { status, body: expect.objectContaining({ success: false, message }) };
}

beforeEach(async () => {
  await resetEngine();
  await removeSeededOrganizations();
  organization = await seedPaidOrganization();
  stranger = await seedPaidOrganization();
  product = await seedProduct(organization);
  await seedTemplates(product);
  strangerProduct = await seedProduct(stranger);
});

afterAll(async () => {
  await resetEngine();
  await removeSeededOrganizations();
  await prisma.$disconnect();
});

describe("listing an organization's leads (integration)", () => {
  it("gives any member the leads best first, with what is known about each", async () => {
    const orbit = await prisma.company.create({
      data: { domain: `${randomUUID()}.example`, name: "Orbit Labs", enrichedAt: new Date() },
    });
    const best = await seedLead(product, {
      lead: { topScore: 95, status: "ready" },
      person: { name: "Robin Orbit", role: "Head of Ops", companyId: orbit.id },
      grade: { kind: "complaining", whyNow: "Their tool lost data" },
    });
    await prisma.signalGrade.create({
      data: {
        leadId: best.id,
        organizationId: organization.organizationId,
        productId: product.id,
        score: 70,
        signalId: (
          await prisma.signal.create({
            data: {
              externalId: randomUUID(),
              kind: "asking",
              postedAt: new Date(),
              source: "x",
              text: "Another invented post",
              url: "https://x.com/robin/status/1",
            },
          })
        ).id,
      },
    });
    const unknown = await seedLead(product, { signal: null });

    await expect(readList()).resolves.toEqual({
      activity: "watching",
      setupIssue: null,
      counts: { ...NO_LEADS, new: 1, ready: 1 },
      page: 1,
      pageSize: PAGE_SIZE,
      total: 2,
      leads: [
        {
          id: best.id,
          status: "ready",
          score: 95,
          foundAt: best.createdAt.toISOString(),
          name: "Robin Orbit",
          role: "Head of Ops",
          company: "Orbit Labs",
          lacksContact: false,
          whyNow: "Their tool lost data",
          rejectionCode: null,
          lacksMessage: true,
          signal: { kind: "complaining", source: "reddit" },
          signalCount: 2,
        },
        {
          id: unknown.id,
          status: "new",
          score: 80,
          foundAt: unknown.createdAt.toISOString(),
          name: "Unnamed lead",
          role: null,
          company: null,
          lacksContact: false,
          whyNow: null,
          rejectionCode: null,
          lacksMessage: false,
          signal: null,
          signalCount: 0,
        },
      ],
    });
    await prisma.company.delete({ where: { id: orbit.id } });
  });

  it("names a lead nobody looked up by what the post shows, and never invents a company", async () => {
    await seedLead(product, {
      signal: { authorName: null, authorHandle: "robin_o", authorHeadline: "Ops at a studio" },
    });

    const { leads } = await readList();

    expect(leads).toMatchObject([{ name: "robin_o", role: "Ops at a studio", company: null }]);
  });

  it.each([
    {
      known: "a page without a company",
      name: "Page on news.orbit.example",
      signal: { source: "web", url: "https://www.news.orbit.example/opening" },
      personKey: "https://news.orbit.example/opening",
      lacksContact: true,
    },
    {
      known: "a company's website",
      name: "nova.example",
      signal: { companyDomain: "nova.example", kind: "job_change", source: "web" },
      personKey: "nova.example",
      lacksContact: true,
    },
    {
      known: "a post without an author",
      name: "Someone on Reddit",
      signal: { source: "reddit" },
      personKey: "a post nobody signed",
      lacksContact: false,
    },
  ] as const)("calls a lead $name when all it has is $known", async (lead) => {
    await seedLead(product, {
      lead: { personKey: lead.personKey, status: "ready" },
      signal: { authorHandle: null, authorHeadline: null, authorName: null, ...lead.signal },
    });

    await expect(readList()).resolves.toMatchObject({
      leads: [{ name: lead.name, lacksContact: lead.lacksContact }],
    });
  });

  it.each([
    { company: "Nova", companyName: "Nova", known: "the new employer's name" },
    { company: "Orbit", companyName: null, known: "nothing about the new employer" },
  ])("shows $company after a job change that tells $known", async ({ company, companyName }) => {
    await seedLead(product, {
      person: { company: "Orbit" },
      signal: { companyDomain: null, companyName, kind: "job_change" },
    });

    await expect(readList()).resolves.toMatchObject({ leads: [{ company }] });
  });

  it("leaves rejected and hidden leads out unless they are asked for, and counts every status", async () => {
    await seedLeads(product, 2, "ready");
    await seedLeads(product, 1, "contacted");
    await seedLeads(product, 3, "rejected");
    await seedLeads(product, 2, "hidden");
    const counts = { ...NO_LEADS, ready: 2, contacted: 1, rejected: 3, hidden: 2 };

    const statusesOf = async (query: string) => {
      const list = await readList(query);
      expect(list.counts).toEqual(counts);
      return { total: list.total, statuses: list.leads.map(({ status }) => status).toSorted() };
    };

    await expect(statusesOf("")).resolves.toEqual({
      total: 3,
      statuses: ["contacted", "ready", "ready"],
    });
    await expect(statusesOf("?status=rejected")).resolves.toEqual({
      total: 3,
      statuses: ["rejected", "rejected", "rejected"],
    });
    await expect(statusesOf("?status=hidden")).resolves.toEqual({
      total: 2,
      statuses: ["hidden", "hidden"],
    });
    await expect(statusesOf("?status=won")).resolves.toEqual({ total: 0, statuses: [] });
  });

  it("gives every lead on exactly one page, and the last page past the end", async () => {
    await seedLeads(product, PAGE_SIZE + 3, "ready");

    const first = await readList();
    const second = await readList("?page=2");
    const beyond = await readList("?page=9");

    expect([first.page, second.page, beyond.page]).toEqual([1, 2, 2]);
    expect([first.total, second.total]).toEqual([PAGE_SIZE + 3, PAGE_SIZE + 3]);
    expect(second.leads).toHaveLength(3);
    expect(beyond.leads).toEqual(second.leads);
    expect(new Set([...first.leads, ...second.leads].map(({ id }) => id)).size).toBe(PAGE_SIZE + 3);
  });

  it.each<{ activity: LeadActivity; state: string; change: () => Promise<unknown> }>([
    {
      activity: "not_described",
      state: "no product",
      change: async () => prisma.product.delete({ where: { id: product.id } }),
    },
    {
      activity: "reading_website",
      state: "a website being read",
      change: async () =>
        prisma.product.update({ where: { id: product.id }, data: { status: "building" } }),
    },
    {
      activity: "needs_description",
      state: "a website that said too little",
      change: async () =>
        prisma.product.update({ where: { id: product.id }, data: { status: "needs_description" } }),
    },
    {
      activity: "paused",
      state: "a paused product",
      change: async () =>
        prisma.product.update({ where: { id: product.id }, data: { status: "paused" } }),
    },
    {
      activity: "searching",
      state: "searches that just started",
      change: async () =>
        prisma.productQuery.create({
          data: {
            organization: { connect: { id: organization.organizationId } },
            product: { connect: { id: product.id } },
            origin: "planned",
            query: {
              create: {
                fingerprint: randomUUID(),
                intervalMinutes: 60,
                kind: "asking",
                nextRunAt: new Date(Date.now() + time.ONE_DAY),
                source: "reddit",
                spec: { type: "phrase", phrase: "invoice reminders" },
              },
            },
          },
        }),
    },
  ])("says $activity for $state", async ({ activity, change }) => {
    await change();

    await expect(readList()).resolves.toMatchObject({ activity, leads: [], total: 0 });
  });

  it.each(["?page=0", "?page=two", "?status=lost"])("refuses %s", async (query) => {
    const response = await web(organization.owner, "GET", leadsPath(organization, query));

    expect(response.status).toBe(httpStatus.BAD_REQUEST);
  });
});

describe("one lead (integration)", () => {
  it("tells why it was found, every signal, what is known about the company, and what to write", async () => {
    const orbit = await prisma.company.create({
      data: {
        country: "PT",
        domain: `${randomUUID()}.example`,
        enrichedAt: new Date(),
        name: "Orbit Labs",
        size: "11-50",
      },
    });
    const lead = await seedLead(product, {
      lead: {
        channel: "direct",
        messages: { reply: written("In public"), direct: written("Hi Robin") },
        status: "ready",
      },
      person: { name: "Robin Orbit", company: "Orbit", companyId: orbit.id, location: "Lisbon" },
      signal: {
        postedAt: new Date("2026-12-01T10:00:00Z"),
        text: "Losing\u200B invoices",
        url: "https://reddit.com/r/saas/1",
      },
      grade: { kind: "complaining", whyNow: "Their tool lost data" },
    });
    const event = await prisma.signal.create({
      data: {
        externalId: randomUUID(),
        kind: "engaging",
        postedAt: new Date("2026-12-05T10:00:00Z"),
        source: "x",
        text: "Reacted (LIKE) to a post by Nova",
        url: "javascript:alert(1)",
      },
    });
    await prisma.signalGrade.create({
      data: {
        leadId: lead.id,
        organizationId: organization.organizationId,
        productId: product.id,
        score: 60,
        signalId: event.id,
      },
    });

    await expect(readLead(lead.id)).resolves.toEqual({
      id: lead.id,
      status: "ready",
      score: 80,
      foundAt: lead.createdAt.toISOString(),
      name: "Robin Orbit",
      role: lead.topSignal?.authorHeadline ?? null,
      company: "Orbit",
      lacksContact: false,
      whyNow: "Their tool lost data",
      rejectionCode: null,
      companyIndustry: null,
      companyLocation: "PT",
      companySize: "11-50",
      companyWebsite: orbit.domain,
      location: "Lisbon",
      profileUrl: lead.person?.profileUrl,
      messages: [
        {
          channel: "direct",
          sendTo: lead.person?.profileUrl,
          sent: false,
          subject: null,
          text: "Hi Robin",
        },
        {
          channel: "reply",
          sendTo: "https://reddit.com/r/saas/1",
          sent: false,
          subject: null,
          text: "In public",
        },
      ],
      signals: [
        {
          id: event.id,
          kind: "engaging",
          source: "x",
          postedAt: "2026-12-05T10:00:00.000Z",
          text: "Reacted to a post by Nova",
          url: null,
          whyNow: null,
        },
        {
          id: lead.topSignalId,
          kind: "complaining",
          source: "reddit",
          postedAt: "2026-12-01T10:00:00.000Z",
          text: "Losing invoices",
          url: "https://reddit.com/r/saas/1",
          whyNow: "Their tool lost data",
        },
      ],
      templateIssue: null,
    });
    await prisma.company.delete({ where: { id: orbit.id } });
  });

  it("offers no public reply and no address when a company has a job opening", async () => {
    const { id } = await seedLead(product, {
      lead: {
        channel: "direct",
        messages: { reply: written("In public"), direct: written("Hi there") },
        personKey: "https://linkedin.com/company/orbit",
        status: "ready",
      },
      signal: { authorHeadline: null, authorName: null, companyName: "Orbit", kind: "hiring" },
    });

    await expect(readLead(id)).resolves.toMatchObject({
      name: "Orbit",
      role: null,
      company: "Orbit",
      lacksContact: true,
      profileUrl: "https://linkedin.com/company/orbit",
      messages: [{ channel: "direct", sendTo: null, text: "Hi there" }],
    });
  });

  it("shows the post behind a lead that has no grade, and an email to its address", async () => {
    const { id, topSignalId } = await seedLead(product, {
      lead: { channel: "email", messages: { email: written("Hi", "Invoices") }, status: "ready" },
      person: { email: "robin@orbit.example" },
      signal: { text: "" },
    });
    await prisma.signalGrade.deleteMany({ where: { leadId: id } });

    await expect(readLead(id)).resolves.toMatchObject({
      whyNow: null,
      messages: [{ channel: "email", sendTo: "robin@orbit.example", subject: "Invoices" }],
      signals: [{ id: topSignalId, source: "reddit", text: null, whyNow: null }],
    });
  });

  it("marks the message of one channel as sent once, whoever asks again", async () => {
    const { id } = await seedLead(product, {
      lead: {
        channel: "direct",
        messages: { reply: written("In public"), direct: written("Hi Robin") },
        status: "ready",
      },
    });

    const first = await markSent(id, "reply");
    const again = await markSent(id, "direct", organization.owner);

    for (const response of [first, again]) {
      expect(response.status).toBe(httpStatus.OK);
      expect(LeadResponseSchema.parse(await response.json()).data).toMatchObject({
        status: "contacted",
        messages: [
          { channel: "direct", sent: false },
          { channel: "reply", sent: true },
        ],
      });
    }

    await expect(prisma.lead.findUnique({ where: { id } })).resolves.toMatchObject({
      status: "contacted",
      sentChannel: "reply",
      sentText: "In public",
    });
    await expect(prisma.leadEvent.findMany({ where: { leadId: id } })).resolves.toMatchObject([
      { type: "contacted" },
    ]);
  });

  it.each(["new", "hidden", "replied", "won", "rejected"] as const)(
    "changes nothing when a %s lead is marked as sent",
    async (status) => {
      const { id } = await seedLead(product, { lead: { status } });

      const response = await markSent(id, "direct");

      expect(response.status).toBe(httpStatus.OK);
      await expect(prisma.lead.findUnique({ where: { id } })).resolves.toMatchObject({
        status,
        sentChannel: null,
      });
      await expect(prisma.leadEvent.count({ where: { leadId: id } })).resolves.toBe(0);
    },
  );

  it("shows a sent text that has no written message", async () => {
    const { id } = await seedLead(product, {
      lead: { sentChannel: "email", sentText: "My own words", status: "contacted" },
    });

    await expect(readLead(id)).resolves.toMatchObject({
      messages: [{ channel: "email", sendTo: null, sent: true, text: "My own words" }],
    });
  });

  it("stores the text that was shown, not the template as it is by then", async () => {
    const { id } = await seedLead(product, { lead: { status: "ready" } });
    await useTemplate("How do you handle late payers?");
    const [message] = (await readLead(id)).messages;
    await useTemplate("Late payers? Try something new.");

    const lead = await answeredLead(
      await putSent(id, { channel: message?.channel, text: message?.text }),
    );

    expect(lead.messages).toContainEqual(
      expect.objectContaining({ sent: true, text: "How do you handle late payers?" }),
    );
    await expect(prisma.lead.findUnique({ where: { id } })).resolves.toMatchObject({
      sentChannel: message?.channel,
      sentText: "How do you handle late payers?",
    });
  });

  it("keeps the subject of an email whose text is sent as it was written", async () => {
    const { id } = await seedLead(product, {
      lead: { messages: { email: written("Hi Robin", "Invoices") }, status: "ready" },
      person: { email: "robin@orbit.example" },
    });

    const lead = await answeredLead(await putSent(id, { channel: "email", text: " Hi Robin " }));

    expect(lead.messages).toMatchObject([{ sent: true, subject: "Invoices", text: "Hi Robin" }]);
  });

  it("marks a lead without a message as sent, without a channel, and takes it back", async () => {
    const { id } = await seedLead(product, { lead: { status: "new" } });
    await useTemplate("Hi {last_name}");
    await expect(deliverDraft(id)).resolves.toBe("acknowledged");
    await expect(readLead(id)).resolves.toMatchObject({ messages: [], status: "ready" });

    const sent = await answeredLead(await putSent(id, {}));

    expect(sent).toMatchObject({ messages: [], status: "contacted" });
    await expect(prisma.lead.findUnique({ where: { id } })).resolves.toMatchObject({
      sentChannel: null,
      sentText: null,
    });
    await expect(answeredLead(await undo(id, "sent"))).resolves.toMatchObject({
      messages: [],
      status: "ready",
    });
  });

  it.each([
    ["empty", ""],
    ["invisible", " \u200B "],
    ["too long", "a".repeat(5001)],
  ])("refuses a sent text that is %s", async (_case, text) => {
    const { id } = await seedLead(product, { lead: { status: "ready" } });

    expect((await putSent(id, { channel: "direct", text })).status).toBe(httpStatus.BAD_REQUEST);
  });

  it("refuses an unknown channel and a malformed id", async () => {
    const { id } = await seedLead(product, { lead: { status: "ready" } });

    expect((await markSent(id, "phone")).status).toBe(httpStatus.BAD_REQUEST);
    expect((await markSent("lead-1", "direct")).status).toBe(httpStatus.BAD_REQUEST);
  });
});

describe("rejecting a lead and taking it back (integration)", () => {
  it("rejects without a reason, then takes one, another one, and none again", async () => {
    const { id } = await seedLead(product, { lead: { status: "ready" } });

    const answers = [];
    for (const reason of [null, "wrong_role", "wrong_location", null]) {
      answers.push(await answeredLead(await changeRejection(id, reason)));
    }

    expect(answers.map(({ rejectionCode, status }) => ({ rejectionCode, status }))).toEqual([
      { rejectionCode: null, status: "rejected" },
      { rejectionCode: "wrong_role", status: "rejected" },
      { rejectionCode: "wrong_location", status: "rejected" },
      { rejectionCode: null, status: "rejected" },
    ]);
    await expect(eventsOf(id)).resolves.toEqual(["rejected"]);
  });

  it("keeps the time of the rejection when only its reason changes", async () => {
    const statusChangedAt = new Date(Date.now() - time.ONE_DAY);
    const { id } = await seedLead(product, { lead: { status: "rejected", statusChangedAt } });

    await answeredLead(await changeRejection(id, "wrong_industry"));

    await expect(prisma.lead.findUnique({ where: { id } })).resolves.toMatchObject({
      rejectionCode: "wrong_industry",
      statusChangedAt,
    });
  });

  it.each([
    { job: "lead.enrich", messages: {}, status: "new" },
    { job: "lead.draft", messages: { direct: written("Hi Robin") }, status: "ready" },
  ] as const)(
    "brings a $status lead back as it was and goes on with it",
    async ({ job, messages, status }) => {
      const { id } = await seedLead(product, { lead: { messages, status } });
      await answeredLead(await changeRejection(id, "wrong_role"));
      sentJobs.length = 0;

      const lead = await answeredLead(await undo(id, "rejection"));

      expect(lead).toMatchObject({ rejectionCode: null, status });
      expect(sentJobs).toContainEqual({ leadId: id, type: job });
      await expect(eventsOf(id)).resolves.toEqual([]);
    },
  );

  it("brings a contacted lead back with what was sent", async () => {
    const { id } = await seedLead(product, {
      lead: { messages: { direct: written("Hi Robin") }, status: "ready" },
    });
    await markSent(id, "direct");
    await changeRejection(id, null);

    const lead = await answeredLead(await undo(id, "rejection"));

    expect(lead).toMatchObject({ messages: [{ sent: true }], status: "contacted" });
    await expect(eventsOf(id)).resolves.toEqual(["contacted"]);
  });

  it("takes back a message marked as sent, so the report doesn't count it", async () => {
    const { id } = await seedLead(product, {
      lead: { messages: { direct: written("Hi Robin") }, status: "ready" },
    });
    const contacted = async () => {
      const { totals } = await repositories.leadReport.countOutcomes({
        foundAfter: new Date(0),
        organizationId: organization.organizationId,
        searchLimit: 1,
      });
      return totals.contacted;
    };
    await markSent(id, "direct");
    await expect(contacted()).resolves.toBe(1);

    const lead = await answeredLead(await undo(id, "sent"));

    expect(lead).toMatchObject({ messages: [{ sent: false }], status: "ready" });
    await expect(contacted()).resolves.toBe(0);
    await expect(prisma.lead.findUnique({ where: { id } })).resolves.toMatchObject({
      sentChannel: null,
      sentText: null,
    });
  });

  it.each([
    { status: "replied", what: "sent" },
    { status: "rejected", what: "sent" },
    { status: "ready", what: "rejection" },
    { status: "won", what: "rejection" },
  ] as const)(
    "changes nothing when $what is undone on a $status lead",
    async ({ status, what }) => {
      const { id } = await seedLead(product, { lead: { rejectionReason: "Too small", status } });
      const before = await prisma.lead.findUnique({ where: { id } });

      await expect(answeredLead(await undo(id, what))).resolves.toMatchObject({ status });

      await expect(prisma.lead.findUnique({ where: { id } })).resolves.toEqual(before);
    },
  );

  it.each(["too_expensive", 1, undefined])("refuses the reason %s", async (reason) => {
    const { id } = await seedLead(product, { lead: { status: "ready" } });

    expect((await changeRejection(id, reason)).status).toBe(httpStatus.BAD_REQUEST);
    await expect(prisma.lead.findUnique({ where: { id } })).resolves.toMatchObject({
      status: "ready",
    });
  });
});

describe("who may see leads (integration)", () => {
  it("refuses a lead of another organization by its id, and leaves it as it was", async () => {
    const missing = refused(httpStatus.NOT_FOUND, errors.NOT_FOUND);

    for (const status of ["ready", "contacted", "rejected"] as const) {
      const theirs = await seedLead(strangerProduct, { lead: { status } });
      const before = await prisma.lead.findUnique({ where: { id: theirs.id } });

      for (const owner of [organization, stranger]) {
        for (const { body, method, rest } of LEAD_CALLS) {
          const path = leadsPath(owner, `/${theirs.id}${rest}`);
          await expect(refusal(await web(organization.owner, method, path, body))).resolves.toEqual(
            missing,
          );
        }
      }

      await expect(prisma.lead.findUnique({ where: { id: theirs.id } })).resolves.toEqual(before);
    }
  });

  it("opens no lead and records nothing without a subscription, for the owner too", async () => {
    const { id } = await seedLead(product, { lead: { status: "ready" } });
    await endPlan(organization);

    for (const user of [organization.owner, organization.member]) {
      for (const { body, method, rest } of LEAD_CALLS) {
        const response = await web(user, method, leadsPath(organization, `/${id}${rest}`), body);

        await expect(refusal(response)).resolves.toEqual(
          refused(httpStatus.PAYMENT_REQUIRED, errors.ORGANIZATION_ACCESS_RESTRICTED),
        );
      }
    }

    await expect(prisma.leadEvent.count({ where: { leadId: id } })).resolves.toBe(0);
  });

  it("keeps another organization's leads out of the list and the number", async () => {
    await seedLeads(product, 1, "ready");
    const theirs = await seedLead(strangerProduct, { lead: { status: "ready" } });

    const { counts, leads } = await readList();
    const count = await web(organization.owner, "GET", leadsPath(organization, "/count"));

    expect(leads.map(({ id }) => id)).not.toContain(theirs.id);
    expect(counts.ready).toBe(1);
    expect(LeadCountResponseSchema.parse(await count.json()).data).toEqual({ count: 1 });
  });

  it.each(["", "?status=ready", "/count"])(
    "answers a person of another organization like one that does not exist: %s",
    async (rest) => {
      await seedLeads(product, 1, "ready");

      const response = await web(stranger.owner, "GET", leadsPath(organization, rest));

      await expect(refusal(response)).resolves.toEqual(
        refused(httpStatus.NOT_FOUND, errors.NOT_FOUND),
      );
    },
  );

  it.each<LeadCall>([
    { method: "GET", rest: "" },
    { method: "GET", rest: "/count" },
    ...LEAD_CALLS.map((call) => ({ ...call, rest: `/${randomUUID()}${call.rest}` })),
  ])("asks a signed-out caller to sign in: $method $rest", async ({ body, method, rest }) => {
    mockGetSession.mockResolvedValue(null);

    const response = await app.request(`/api${leadsPath(organization, rest)}`, {
      method,
      headers: { "content-type": "application/json" },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });

    expect(response.status).toBe(httpStatus.UNAUTHORIZED);
  });

  it("gives the owner of an unpaid organization the number of leads waiting, and no lead", async () => {
    await seedLeads(product, 1, "new");
    await seedLeads(product, 2, "ready");
    await seedLeads(product, 1, "contacted");
    await seedLeads(product, 2, "rejected");
    await seedLeads(product, 2, "hidden");
    await endPlan(organization);

    const list = await web(organization.owner, "GET", leadsPath(organization));
    const count = await web(organization.owner, "GET", leadsPath(organization, "/count"));

    await expect(refusal(list)).resolves.toEqual(
      refused(httpStatus.PAYMENT_REQUIRED, errors.ORGANIZATION_ACCESS_RESTRICTED),
    );
    expect(LeadCountResponseSchema.parse(await count.json()).data).toEqual({ count: 3 });
  });

  it("gives other members of an unpaid organization nothing", async () => {
    await endPlan(organization);

    for (const rest of ["", "/count"]) {
      const response = await web(organization.admin, "GET", leadsPath(organization, rest));
      expect(response.status).toBe(httpStatus.PAYMENT_REQUIRED);
    }
  });
});
