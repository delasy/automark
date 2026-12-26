import { errors, httpStatus, time } from "@huglead/shared/constants";
import {
  LeadListResponseSchema,
  LeadResponseSchema,
  MessagePreviewResponseSchema,
  MessageStyleResponseSchema,
  type LeadDetailsDto,
} from "@huglead/shared/dtos";
import type { SaveMessageStyleBodySchema } from "@huglead/shared/validators";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as z from "zod";
import { jobDelays, sentJobs } from "../helpers/cloudflare-workers.js";
import type { LeadSeed } from "../helpers/engine-leads.js";
import { installFetchRoutes } from "../helpers/fetch-routes.js";
import { serveWriter } from "../helpers/lead-writer.js";
import { sessionClient, type SessionTestUser } from "../helpers/session-client.js";

const { mockGetSession } = vi.hoisted(() => {
  process.env.OPENROUTER_API_KEY = "openrouter-test-key";
  return { mockGetSession: vi.fn<() => Promise<unknown>>() };
});

vi.mock("../../src/lib/auth.js", () => ({
  auth: {
    api: { getSession: async () => ({ headers: new Headers(), response: await mockGetSession() }) },
    handler: vi.fn(),
  },
}));

const { app } = await import("../../src/app.js");
const { prisma, repositories } = await import("@huglead/db");
const { sendLeadsWithoutMessage } = await import("../../src/engine/leads-without-message.js");
const { getLeadTool } = await import("../../src/engine/tools/get-lead.tool.js");
const { getTemplatesTool } = await import("../../src/engine/tools/get-templates.tool.js");
const { listLeadsTool } = await import("../../src/engine/tools/list-leads.tool.js");
const { recordOutcomesTool } = await import("../../src/engine/tools/record-outcomes.tool.js");
const { updateTemplateTool } = await import("../../src/engine/tools/update-template.tool.js");
const { deliverDraft, seedLead, seedLeads, seedTemplates, storedLead, written } =
  await import("../helpers/engine-leads.js");
const { resetEngine } = await import("../helpers/engine-source.js");
const { endPlan, removeSeededOrganizations, seedPaidOrganization } =
  await import("../helpers/organization-roster.js");

const web = sessionClient(app, mockGetSession);

const REPLY = "Chasing invoices by hand gets old fast.";
const DIRECT = "Late payers are a pain. Worth a look?";
const WRITTEN = { direct: written(DIRECT), reply: written(REPLY) };
const NAMED = "Hi {first_name}, how does {company} handle late payers?";
const PLAIN = "How do you handle late payers today?";

let organization: Awaited<ReturnType<typeof seedPaidOrganization>>;
let product: Awaited<ReturnType<typeof seedProduct>>;
let writerCalls: ReturnType<typeof serveWriter>;

async function seedProduct({ organizationId }: { organizationId: string }) {
  const seeded = await prisma.product.create({
    data: {
      organizationId,
      url: "https://acme.example",
      name: "Acme",
      status: "ready",
      competitors: [],
      painPoints: [],
      exclusions: [],
    },
  });
  await seedTemplates(seeded);

  return seeded;
}

async function seedReady(seed: LeadSeed = {}) {
  return seedLead(product, {
    ...seed,
    lead: { channel: "reply", messages: WRITTEN, status: "ready", ...seed.lead },
  });
}

async function seedFromLinkedIn(seed: LeadSeed = {}) {
  const profileUrl = `https://linkedin.com/in/robin-${randomUUID()}`;

  return seedReady({
    ...seed,
    lead: { personKey: profileUrl, topScore: 70, ...seed.lead },
    signal: {
      authorHeadline: "Head of Finance at Orbit Labs",
      authorName: "Robin Vale",
      authorProfileUrl: profileUrl,
      source: "linkedin",
      ...seed.signal,
    },
  });
}

function pathOf(rest: string, { organizationId } = organization): string {
  return `/organizations/${organizationId}${rest}`;
}

async function readStyle(user: SessionTestUser = organization.member) {
  const response = await web(user, "GET", pathOf("/messages"));
  expect(response.status).toBe(httpStatus.OK);

  return MessageStyleResponseSchema.parse(await response.json()).data;
}

async function save(body: z.input<typeof SaveMessageStyleBodySchema>) {
  const response = await web(organization.admin, "PUT", pathOf("/messages"), body);
  expect(response.status).toBe(httpStatus.OK);

  return MessageStyleResponseSchema.parse(await response.json()).data;
}

async function useTemplate(text: string) {
  return save({ mode: "template", text });
}

async function preview(text: string, leadId: string | null = null) {
  const body = { leadId, text };
  const response = await web(organization.admin, "POST", pathOf("/messages/preview"), body);
  expect(response.status).toBe(httpStatus.OK);

  return MessagePreviewResponseSchema.parse(await response.json()).data;
}

async function changeLead(
  method: "DELETE" | "GET" | "PUT",
  leadId: string,
  rest = "",
  body?: object,
): Promise<LeadDetailsDto> {
  const response = await web(organization.member, method, pathOf(`/leads/${leadId}${rest}`), body);
  expect(response.status).toBe(httpStatus.OK);

  return LeadResponseSchema.parse(await response.json()).data;
}

async function drawer(leadId: string): Promise<LeadDetailsDto> {
  return changeLead("GET", leadId);
}

async function markSent(leadId: string, channel: string): Promise<LeadDetailsDto> {
  return changeLead("PUT", leadId, "/sent", { channel });
}

function textsOf({ messages }: Pick<LeadDetailsDto, "messages">) {
  return Object.fromEntries(messages.map(({ channel, text }) => [channel, text]));
}

beforeEach(async () => {
  installFetchRoutes();
  await resetEngine();
  await removeSeededOrganizations();
  organization = await seedPaidOrganization();
  product = await seedProduct(organization);
  writerCalls = serveWriter();
});

afterEach(() => {
  expect(writerCalls).toEqual([]);
  vi.unstubAllGlobals();
});

afterAll(async () => {
  await resetEngine();
  await removeSeededOrganizations();
  await prisma.$disconnect();
});

describe("choosing how messages are written (integration)", () => {
  it("starts with Huglead writing, and tells for how many unsent leads each variable is known", async () => {
    await seedReady();
    await seedFromLinkedIn();
    await seedReady({ lead: { messages: {} } });
    await seedReady({ lead: { messages: { reply: written(REPLY) }, status: "won" } });

    await expect(readStyle()).resolves.toEqual({
      mode: "ai",
      subject: null,
      text: null,
      senderName: "Roster User",
      checkedLeads: 3,
      knownFor: { first_name: 1, last_name: 1, company: 1, job_title: 1, sender_name: 3 },
      unsentLeads: 3,
      unwrittenLeads: 1,
    });
  });

  it("gives each unsent lead the template at once, without the writer, and exactly as previewed", async () => {
    const known = await seedFromLinkedIn();
    const unknown = await seedReady({ person: { name: "Sam Reddit" } });
    const previews = [await preview(NAMED, known.id), await preview(NAMED, unknown.id)];

    await expect(useTemplate(NAMED)).resolves.toMatchObject({ mode: "template", text: NAMED });

    const [forKnown, forUnknown] = [await drawer(known.id), await drawer(unknown.id)];
    expect(previews.map(({ lead }) => lead)).toEqual(
      [forKnown, forUnknown].map(({ id, messages, templateIssue }) => ({
        id,
        isDisclosureAdded: false,
        messages,
        templateIssue,
      })),
    );
    expect(textsOf(forKnown)).toEqual({
      direct: "Hi Robin, how does Orbit Labs handle late payers?",
      reply: "Hi Robin, how does Orbit Labs handle late payers?",
    });
    expect(forUnknown).toMatchObject({
      messages: [],
      templateIssue: { missing: ["first_name", "company"], tooLong: [] },
    });
    expect(sentJobs).toEqual([]);
  });

  it("saves an email subject with the text, shows it on the lead's email, and takes it away again", async () => {
    const lead = await seedFromLinkedIn({ person: { email: "robin@orbit.example" } });
    const subject = "Late payers at {company|your company}";
    const previewed = await web(organization.admin, "POST", pathOf("/messages/preview"), {
      leadId: lead.id,
      subject,
      text: PLAIN,
    });
    const inPreview = MessagePreviewResponseSchema.parse(await previewed.json()).data.lead;
    const subjectsOf = async () =>
      Object.fromEntries(
        (await drawer(lead.id)).messages.map(({ channel, subject: shown }) => [channel, shown]),
      );

    await save({ mode: "template", subject, text: PLAIN });

    await expect(readStyle()).resolves.toMatchObject({ mode: "template", subject, text: PLAIN });
    await expect(subjectsOf()).resolves.toEqual({
      direct: null,
      email: "Late payers at Orbit Labs",
      reply: null,
    });
    expect(inPreview?.messages).toEqual((await drawer(lead.id)).messages);

    await save({ mode: "template", subject: null, text: PLAIN });
    await expect(readStyle()).resolves.toMatchObject({ subject: null, text: PLAIN });
    await expect(subjectsOf()).resolves.toMatchObject({ email: null });
  });

  it("keeps the subject on the lead's email once it is marked as sent", async () => {
    const lead = await seedFromLinkedIn({
      lead: { status: "ready" },
      person: { email: "robin@orbit.example" },
    });
    await save({ mode: "template", subject: "Late payers", text: PLAIN });

    const sent = await changeLead("PUT", lead.id, "/sent", { channel: "email", text: PLAIN });

    expect(sent.messages).toContainEqual(
      expect.objectContaining({
        channel: "email",
        sent: true,
        subject: "Late payers",
        text: PLAIN,
      }),
    );
  });

  it("goes on with Huglead's messages while no template is written", async () => {
    const lead = await seedReady();
    await repositories.product.saveMessageMode(product.id, "template");

    await expect(readStyle()).resolves.toMatchObject({ mode: "ai", text: null });
    expect(textsOf(await drawer(lead.id))).toEqual({ direct: DIRECT, reply: REPLY });
  });

  it("knows no sender's name without an owner, and has nothing to choose without a product", async () => {
    await seedReady();
    const { owner, organizationId } = organization;
    await prisma.organizationMember.deleteMany({ where: { organizationId, userId: owner.id } });

    await expect(readStyle()).resolves.toMatchObject({
      knownFor: { sender_name: 0 },
      senderName: null,
    });
    await prisma.product.delete({ where: { id: product.id } });
    const response = await web(organization.member, "GET", pathOf("/messages"));
    expect(response.status).toBe(httpStatus.NOT_FOUND);
  });

  it("marks a ready lead without a message in the list", async () => {
    const known = await seedFromLinkedIn();
    const unknown = await seedReady();
    await useTemplate(NAMED);

    const response = await web(organization.member, "GET", pathOf("/leads"));
    const { leads } = LeadListResponseSchema.parse(await response.json()).data;

    expect(leads.map(({ id, lacksMessage }) => [id, lacksMessage])).toEqual([
      [unknown.id, true],
      [known.id, false],
    ]);
  });

  it("keeps a sent message through every later change of the choice and the text", async () => {
    const byAi = await seedReady();
    const byTemplate = await seedReady({
      lead: { messages: { ...WRITTEN, email: written("Late payers cost you evenings.", "Late") } },
      person: { email: "robin@orbit.example" },
    });
    await markSent(byAi.id, "reply");
    await useTemplate("Try Acme for late payers.");
    await markSent(byTemplate.id, "email");
    const sentOf = async (leadId: string) =>
      (await drawer(leadId)).messages.filter(({ sent }) => sent);
    const before = [await sentOf(byAi.id), await sentOf(byTemplate.id)];

    expect(before).toMatchObject([
      [{ channel: "reply", subject: null, text: REPLY }],
      [{ channel: "email", subject: null, text: "Try Acme for late payers." }],
    ]);

    for (const style of [
      { mode: "template", text: PLAIN },
      { mode: "ai" },
      { mode: "template", text: NAMED },
    ] as const) {
      await save(style);
      expect([await sentOf(byAi.id), await sentOf(byTemplate.id)]).toEqual(before);
    }
  });

  it("returns the messages Huglead had written, and never pays for them twice", async () => {
    const lead = await seedReady();
    const before = await drawer(lead.id);

    await useTemplate(PLAIN);
    expect(textsOf(await drawer(lead.id))).toEqual({ direct: PLAIN, reply: PLAIN });
    await expect(save({ mode: "ai" })).resolves.toMatchObject({ mode: "ai", text: PLAIN });
    await useTemplate(NAMED);
    await save({ mode: "ai" });

    await expect(drawer(lead.id)).resolves.toEqual(before);
    expect(sentJobs).toEqual([]);
  });

  it("sends only the leads that still owe a message to the writer, best first and paced", async () => {
    await useTemplate(PLAIN);
    const outdated = await seedReady({ lead: { topScore: 90 } });
    const unwritten = await seedReady({ lead: { messages: {}, topScore: 80 } });
    await seedReady({ lead: { messages: { reply: written(REPLY, null, 2) }, topScore: 99 } });
    await seedReady({ lead: { messages: {}, status: "contacted" } });
    await prisma.messageTemplate.updateMany({
      where: { channel: "reply", productId: product.id },
      data: { version: 2 },
    });

    await expect(save({ mode: "ai" })).resolves.toMatchObject({ unsentLeads: 2 });

    expect(sentJobs).toEqual([
      { type: "lead.draft", leadId: outdated.id },
      { type: "lead.draft", leadId: unwritten.id },
    ]);
    expect(sentJobs.map((job) => jobDelays.get(job))).toEqual([0, 6]);
    await expect(storedLead(outdated.id)).resolves.toMatchObject({ status: "ready" });
    await expect(storedLead(unwritten.id)).resolves.toMatchObject({ status: "new" });

    await save({ mode: "ai" });
    expect(sentJobs).toHaveLength(2);
  });

  it("queues every message that is out of date, however many there are", async () => {
    await useTemplate(PLAIN);
    await seedLeads(product, 130, "ready");
    await prisma.lead.updateMany({
      where: { productId: product.id },
      data: { messages: { reply: written(REPLY) } },
    });
    await prisma.messageTemplate.updateMany({
      where: { channel: "reply", productId: product.id },
      data: { version: 2 },
    });

    await expect(save({ mode: "ai" })).resolves.toMatchObject({ unwrittenLeads: 130 });

    expect(sentJobs).toHaveLength(130);
    expect(Math.max(...sentJobs.map((job) => jobDelays.get(job) ?? 0))).toBe(129 * 6);
  });

  it("counts every unsent lead, and queues at most a hundred of them at once", async () => {
    await useTemplate(PLAIN);
    await seedLeads(product, 130, "ready");

    await expect(readStyle()).resolves.toMatchObject({ checkedLeads: 130, unwrittenLeads: 130 });
    await expect(preview(PLAIN)).resolves.toMatchObject({ reachedLeads: 130 });
    await save({ mode: "ai" });

    expect(sentJobs).toHaveLength(100);
  });

  it("makes a new lead ready without the writer, and the sweep leaves it alone", async () => {
    await useTemplate(PLAIN);
    const longAgo = new Date(Date.now() - time.ONE_DAY);
    const lead = await seedReady({
      lead: { channel: null, messages: {}, status: "new", statusChangedAt: longAgo },
    });

    await expect(deliverDraft(lead.id)).resolves.toBe("acknowledged");
    await expect(deliverDraft(lead.id)).resolves.toBe("acknowledged");
    await sendLeadsWithoutMessage(new Date(Date.now() + time.ONE_DAY));

    expect(await drawer(lead.id)).toMatchObject({
      messages: [
        { channel: "direct", text: PLAIN },
        { channel: "reply", text: PLAIN },
      ],
      status: "ready",
    });
    const events = await repositories.leadEvent.listByLeadId(lead.id);
    expect(events.map(({ type }) => type)).toEqual(["ready"]);
    expect(sentJobs).toEqual([]);
  });

  it("takes a lead back to ready when marking it as sent is undone", async () => {
    await useTemplate(PLAIN);
    const lead = await seedReady({ lead: { messages: {}, status: "new" } });
    await deliverDraft(lead.id);

    await expect(markSent(lead.id, "direct")).resolves.toMatchObject({
      messages: [{ channel: "direct", sent: true, text: PLAIN }, { channel: "reply" }],
      status: "contacted",
    });
    await expect(changeLead("DELETE", lead.id, "/sent")).resolves.toMatchObject({
      messages: [{ sent: false }, { sent: false }],
      status: "ready",
    });
  });

  it("saves a template for a product that has none yet, but not while its profile is built", async () => {
    await prisma.messageTemplate.deleteMany({ where: { productId: product.id } });
    await useTemplate(PLAIN);
    const stored = await repositories.messageTemplate.listByProductId(product.id);

    expect(stored.map(({ fixedText, version }) => ({ fixedText, version }))).toEqual(
      Array.from({ length: 3 }, () => ({ fixedText: PLAIN, version: 1 })),
    );

    await prisma.product.update({
      where: { id: product.id },
      data: { onboardingStep: "profile", status: "building" },
    });
    const refused = await web(organization.owner, "PUT", pathOf("/messages"), { mode: "ai" });

    expect(refused.status).toBe(httpStatus.CONFLICT);
    await expect(refused.json()).resolves.toMatchObject({ message: errors.PRODUCT_BUILDING });
    await expect(readStyle()).resolves.toMatchObject({ mode: "template" });
  });
});

describe("previewing a template (integration)", () => {
  it("counts who gets it and what is missing, offers the leads it reaches first, and saves nothing", async () => {
    const unknown = await seedReady({ lead: { topScore: 95 } });
    const known = await seedFromLinkedIn();
    const tooFar = await seedFromLinkedIn({
      lead: { topScore: 60 },
      signal: { kind: "engaging" },
    });
    const text = `${NAMED} ${"a".repeat(160)}`;

    await expect(preview(text)).resolves.toMatchObject({
      checkedLeads: 3,
      reachedLeads: 1,
      tooLongLeads: 1,
      missing: [
        { leads: 1, variable: "first_name" },
        { leads: 1, variable: "company" },
      ],
      choices: [
        { id: known.id, isReached: true, name: "Robin Vale", source: "linkedin" },
        { id: unknown.id, isReached: false, name: "Someone on Reddit", source: "reddit" },
        { id: tooFar.id, isReached: false },
      ],
      lead: {
        id: known.id,
        messages: [{ channel: "reply" }],
        templateIssue: { missing: [], tooLong: [{ channel: "direct", maxLength: 200 }] },
      },
    });
    await expect(readStyle()).resolves.toMatchObject({ mode: "ai", text: null });
  });

  it("shows the disclosure that a public reply gets", async () => {
    await seedReady();

    await expect(preview("Try Acme for late payers.")).resolves.toMatchObject({
      lead: {
        isDisclosureAdded: true,
        messages: [
          { channel: "direct", text: "Try Acme for late payers." },
          {
            channel: "reply",
            text: "Try Acme for late payers.\n\nDisclosure: Acme is my product.",
          },
        ],
      },
    });
  });

  it("answers without a lead when there is none, and refuses a text it cannot fill", async () => {
    await expect(preview(PLAIN)).resolves.toMatchObject({
      checkedLeads: 0,
      choices: [],
      lead: null,
    });

    const refused = await web(organization.admin, "POST", pathOf("/messages/preview"), {
      leadId: null,
      text: "Hi {signal}",
    });
    expect(refused.status).toBe(httpStatus.BAD_REQUEST);
  });

  it("does not find another organization's lead", async () => {
    const stranger = await seedPaidOrganization();
    const theirs = await seedLead(await seedProduct(stranger), {
      lead: { messages: WRITTEN, status: "ready" },
    });
    const body = { leadId: theirs.id, text: PLAIN };

    const response = await web(organization.owner, "POST", pathOf("/messages/preview"), body);

    expect(response.status).toBe(httpStatus.NOT_FOUND);
    await expect(preview(PLAIN)).resolves.toMatchObject({ checkedLeads: 0 });
  });

  it("needs an active plan, while the owner of a lapsed one can still change the choice", async () => {
    await seedReady();
    await endPlan(organization);
    const { owner } = organization;

    const previewed = await web(owner, "POST", pathOf("/messages/preview"), {
      leadId: null,
      text: PLAIN,
    });
    const saved = await web(owner, "PUT", pathOf("/messages"), { mode: "template", text: PLAIN });

    expect(previewed.status).toBe(httpStatus.PAYMENT_REQUIRED);
    expect(saved.status).toBe(httpStatus.OK);
  });
});

describe("the founder's own template in the assistant's tools (integration)", () => {
  async function call(tool: typeof getLeadTool, input: object) {
    return tool.call(
      { organizationId: organization.organizationId, role: "owner", userId: "user-1" },
      input,
    );
  }

  it("gives the message of the template, and names what is missing instead of asking to write", async () => {
    const known = await seedFromLinkedIn();
    const unknown = await seedReady();
    await useTemplate(NAMED);
    const text = "Hi Robin, how does Orbit Labs handle late payers?";

    await expect(call(listLeadsTool, {})).resolves.toMatchObject({
      leads: [
        { lead_id: unknown.id, message: null },
        { lead_id: known.id, message: { channel: "direct", outdated: false, text } },
      ],
    });
    await expect(call(getLeadTool, { lead_id: unknown.id })).resolves.toMatchObject({
      best_channel: null,
      messages: [],
      next_step: expect.stringMatching(/\{first_name\} and \{company\}.*Never guess/s),
    });
  });

  it("says by how much the template is too long for the lead", async () => {
    const lead = await seedFromLinkedIn({ signal: { kind: "engaging" } });
    await useTemplate("Long words. ".repeat(20));

    await expect(call(getLeadTool, { lead_id: lead.id })).resolves.toMatchObject({
      messages: [],
      next_step: expect.stringMatching(/239 characters long.*may have 200/s),
    });
  });

  it("shows words sent by another way than the template can use", async () => {
    const lead = await seedReady();
    const sent = { channel: "email", lead_id: lead.id, sent_text: "My own words" };
    await call(recordOutcomesTool, { outcomes: [{ ...sent, outcome: "contacted" }] });
    await useTemplate(PLAIN);

    expect((await drawer(lead.id)).messages).toEqual([
      { channel: "email", sendTo: null, sent: true, subject: null, text: "My own words" },
      expect.objectContaining({ channel: "direct", sent: false, text: PLAIN }),
      expect.objectContaining({ channel: "reply", sent: false, text: PLAIN }),
    ]);
  });

  it("records the text of the template when the founder says that a lead was contacted", async () => {
    const lead = await seedFromLinkedIn({ lead: { channel: null, messages: {} } });
    await useTemplate(PLAIN);

    await call(recordOutcomesTool, { outcomes: [{ lead_id: lead.id, outcome: "contacted" }] });

    await expect(storedLead(lead.id)).resolves.toMatchObject({
      sentChannel: "direct",
      sentText: PLAIN,
    });
  });

  it("never takes a text for the one that was sent when nobody said what was sent", async () => {
    await useTemplate(NAMED);
    const lead = await seedReady();
    const contacted = { channel: "direct", lead_id: lead.id, outcome: "contacted" };
    await call(recordOutcomesTool, { outcomes: [contacted] });

    await useTemplate(PLAIN);
    expect((await drawer(lead.id)).messages).toEqual([]);
    await call(recordOutcomesTool, { outcomes: [{ lead_id: lead.id, outcome: "replied" }] });
    await expect(storedLead(lead.id)).resolves.toMatchObject({
      sentChannel: "direct",
      sentText: null,
      status: "replied",
    });

    await save({ mode: "ai" });
    expect((await drawer(lead.id)).messages.filter(({ sent }) => sent)).toEqual([]);
  });

  it("shows the template, and changes nothing about how Huglead writes while it is in use", async () => {
    await seedReady();
    await useTemplate(PLAIN);
    const before = await repositories.messageTemplate.listByProductId(product.id);

    await expect(call(getTemplatesTool, {})).resolves.toMatchObject({
      products: [{ own_template: PLAIN }],
      next_step: expect.stringContaining("own_template"),
    });
    await expect(
      call(updateTemplateTool, {
        product_id: product.id,
        channel: "reply",
        instructions: "Be brief.",
      }),
    ).resolves.toMatchObject({ status: "own_template_in_use" });
    await expect(repositories.messageTemplate.listByProductId(product.id)).resolves.toEqual(before);
    expect(sentJobs).toEqual([]);
  });
});
