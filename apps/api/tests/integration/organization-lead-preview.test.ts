import type { Prisma } from "@huglead/db";
import { errors, httpStatus, time } from "@huglead/shared/constants";
import {
  type LeadPreviewDto,
  LeadPreviewResponseSchema,
  type LeadPreviewStartDto,
  LeadPreviewStartResponseSchema,
  LeadResponseSchema,
} from "@huglead/shared/dtos";
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sentJobs } from "../helpers/cloudflare-workers.js";
import { type LeadSeed, seedLead } from "../helpers/engine-leads.js";
import { deliverJobs } from "../helpers/engine-profile.js";
import { memorySource, phraseQuery, resetEngine } from "../helpers/engine-source.js";
import {
  endPlan,
  type OrganizationRoster,
  removeSeededOrganizations,
  seedPaidOrganization,
  seedUser,
} from "../helpers/organization-roster.js";
import { endWhenStartedAgo, previewTimes, subscribePaying } from "../helpers/preview.js";
import { sessionClient, type SessionTestUser } from "../helpers/session-client.js";

const { mockGetSession } = vi.hoisted(() => {
  process.env.CONTEXT_DEV_API_KEY = "context-test-key";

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
const { subscribeProduct } = await import("../../src/engine/subscriptions.js");

const web = sessionClient(app, mockGetSession);
const LONG_AGO = new Date("2026-01-01T00:00:00.000Z");
const LOOKED_UP = { enrichedAt: new Date() };

let organization: OrganizationRoster;

async function seedProduct(data: Partial<Prisma.ProductUncheckedCreateInput> = {}) {
  return prisma.product.create({
    data: {
      organizationId: organization.organizationId,
      url: "https://acme.example",
      name: "Acme",
      offer: "Reminds late payers",
      onboardingStep: "leads",
      status: "ready",
      competitors: [],
      painPoints: [],
      exclusions: [],
      ...data,
    },
  });
}

type SeededProduct = Awaited<ReturnType<typeof seedProduct>>;

async function seedSearch(product: SeededProduct, lastRunAt: Date | null): Promise<string> {
  const search = phraseQuery(product, `late payers ${randomUUID()}`);
  const { query } = await subscribeProduct(search, new Date(), memorySource().sources);
  await prisma.signalQuery.update({ where: { id: query.id }, data: { lastRunAt } });

  return query.id;
}

async function seedFound(product: SeededProduct, count: number, seed: LeadSeed = {}) {
  const leads = [];

  for (let index = 0; index < count; index += 1) {
    leads.push(
      await seedLead(product, {
        person: LOOKED_UP,
        ...seed,
        lead: { createdAt: new Date(LONG_AGO.getTime() + index), ...seed.lead },
      }),
    );
  }

  return leads;
}

function pathOf(rest = "preview", { organizationId } = organization): string {
  return `/organizations/${organizationId}/${rest}`;
}

async function read(user = organization.owner): Promise<LeadPreviewDto | null> {
  const response = await web(user, "GET", pathOf());
  expect(response.status).toBe(httpStatus.OK);

  return LeadPreviewResponseSchema.parse(await response.json()).data;
}

async function start(): Promise<LeadPreviewStartDto> {
  const response = await web(organization.owner, "POST", pathOf());
  expect(response.status).toBe(httpStatus.OK);

  return LeadPreviewStartResponseSchema.parse(await response.json()).data;
}

async function decide(
  method: "DELETE" | "PUT",
  leadId: string,
  user: SessionTestUser = organization.owner,
): Promise<Response> {
  return web(
    user,
    method,
    pathOf(`leads/${leadId}/rejection`),
    method === "PUT" ? { reason: "wrong_role" } : undefined,
  );
}

async function expectRefusal(response: Response, status: number, message: string): Promise<void> {
  expect(response.status).toBe(status);
  await expect(response.json()).resolves.toMatchObject({ message, success: false });
}

beforeEach(async () => {
  await resetEngine();
  await prisma.company.deleteMany();
  await removeSeededOrganizations();
  organization = await seedPaidOrganization();
  await prisma.organizationSubscription.deleteMany({
    where: { organizationId: organization.organizationId },
  });
});

afterAll(async () => {
  await resetEngine();
  await prisma.company.deleteMany();
  await removeSeededOrganizations();
  await prisma.$disconnect();
});

describe("starting a preview (integration)", () => {
  it("starts once and then shows that it is planned", async () => {
    const product = await seedProduct();
    await expect(read()).resolves.toBeNull();

    await expect(start()).resolves.toEqual({ status: "started" });
    await expect(start()).resolves.toEqual({ status: "started" });

    expect(sentJobs).toEqual([{ type: "profile.build", productId: product.id }]);
    await expect(read()).resolves.toEqual({
      leads: [],
      posts: { found: 0, read: 0 },
      retryAt: null,
      searches: { done: 0, planning: true, sources: [], total: 0 },
      status: "searching",
    });
  });

  it("says why it does not start", async () => {
    await expect(start()).resolves.toEqual({ reason: "not_ready", status: "refused" });

    const product = await seedProduct();
    await seedSearch(product, null);
    await expect(start()).resolves.toEqual({ reason: "limit_reached", status: "refused" });

    await subscribePaying(organization.organizationId);
    await expect(start()).resolves.toEqual({ reason: "not_allowed", status: "refused" });
  });
});

describe("reading a preview (integration)", () => {
  it("shows the first five people as they were found, with who they are and why", async () => {
    const product = await seedProduct({ previewEndsAt: previewTimes.searching() });
    await seedSearch(product, new Date());
    await seedSearch(product, null);
    const { id: companyId } = await prisma.company.create({
      data: {
        domain: "orbit.example",
        enrichedAt: new Date(),
        industry: "Software Development",
        location: "Lisbon",
        name: "Orbit Labs",
      },
    });
    const [first] = await seedFound(product, 1, {
      grade: { kind: "complaining", whyNow: "Waits weeks for payment" },
      lead: { topScore: 71 },
      person: { ...LOOKED_UP, companyId, name: "Robin Orbit", role: "Studio owner" },
    });
    await seedFound(product, 1, { lead: { status: "hidden" } });
    const others = await seedFound(product, 5, {
      lead: { createdAt: undefined, topScore: 95 },
      person: { ...LOOKED_UP, location: "Porto, Portugal" },
    });

    const preview = await read();

    expect(preview).toMatchObject({
      posts: { found: 7, read: 0 },
      retryAt: null,
      searches: { done: 1, planning: false, sources: ["reddit"], total: 2 },
      status: "done",
    });
    expect(preview?.leads.map(({ id }) => id)).toEqual(
      [first, ...others.slice(0, 4)].map((lead) => lead?.id),
    );
    expect(preview?.leads[0]).toMatchObject({
      company: "Orbit Labs",
      industry: "Software Development",
      location: "Lisbon",
      name: "Robin Orbit",
      role: "Studio owner",
      signal: { kind: "complaining", source: "reddit" },
      whyNow: "Waits weeks for payment",
    });
    expect(preview?.leads[1]).toMatchObject({ industry: null, location: "Porto, Portugal" });
  });

  it("waits for the lookup of a person, but not longer than a minute", async () => {
    const product = await seedProduct({ previewEndsAt: previewTimes.searched() });
    await seedSearch(product, new Date());
    const [lead] = await seedFound(product, 1, {
      lead: { createdAt: new Date(), personKey: "https://linkedin.com/in/robin" },
      person: undefined,
    });

    await expect(read()).resolves.toMatchObject({ leads: [], status: "searching" });

    await prisma.lead.update({
      where: { id: lead?.id },
      data: { createdAt: new Date(Date.now() - time.ONE_MINUTE) },
    });
    await prisma.signalGrade.updateMany({ data: { gradedAt: new Date() } });

    await expect(read()).resolves.toMatchObject({ leads: [{ id: lead?.id }], status: "done" });
  });

  it("waits for the company of a person who is known", async () => {
    const product = await seedProduct({ previewEndsAt: previewTimes.searched() });
    await seedSearch(product, new Date());
    const { id: companyId } = await repositories.company.findOrCreate({ domain: "orbit.example" });
    await seedFound(product, 1, {
      lead: { createdAt: new Date() },
      person: { ...LOOKED_UP, companyId },
    });
    await prisma.signalGrade.updateMany({ data: { gradedAt: new Date() } });
    await expect(read()).resolves.toMatchObject({ leads: [], status: "searching" });

    await prisma.company.update({ where: { id: companyId }, data: LOOKED_UP });
    await expect(read()).resolves.toMatchObject({ leads: [{}], status: "done" });
  });

  it("waits up to a minute for an employer known only by name that may miss a target", async () => {
    const product = await seedProduct({
      previewEndsAt: previewTimes.searched(),
      targetLocations: ["Germany"],
    });
    await seedSearch(product, new Date());
    const [lead] = await seedFound(product, 1, {
      lead: { createdAt: new Date() },
      person: { ...LOOKED_UP, company: "Orbit Labs" },
    });
    await prisma.signalGrade.updateMany({ data: { gradedAt: new Date() } });
    await expect(read()).resolves.toMatchObject({ leads: [], status: "searching" });

    const shown = { leads: [{ id: lead?.id }], status: "done" };
    await prisma.product.update({ where: { id: product.id }, data: { targetLocations: [] } });
    await expect(read()).resolves.toMatchObject(shown);

    await prisma.product.update({
      where: { id: product.id },
      data: { targetLocations: ["Germany"] },
    });
    await prisma.lead.update({
      where: { id: lead?.id },
      data: { createdAt: new Date(Date.now() - time.ONE_MINUTE) },
    });
    await expect(read()).resolves.toMatchObject(shown);
  });

  it("keeps showing a person whose post is gone", async () => {
    const product = await seedProduct({ previewEndsAt: previewTimes.ended() });
    await seedSearch(product, new Date());
    const [lead] = await seedFound(product, 1, { signal: null });

    await expect(read()).resolves.toMatchObject({
      leads: [{ id: lead?.id, signal: null }],
      status: "done",
    });
  });

  it("shows a person nobody can look up at once", async () => {
    const product = await seedProduct({ previewEndsAt: previewTimes.searched() });
    await seedSearch(product, new Date());
    const [lead] = await seedFound(product, 1, {
      lead: { createdAt: new Date() },
      person: undefined,
    });
    await prisma.signalGrade.updateMany({ data: { gradedAt: new Date() } });

    await expect(read()).resolves.toMatchObject({ leads: [{ id: lead?.id }], status: "done" });
  });

  it("waits as long for who takes the place of a hidden lead, and keeps showing the others", async () => {
    const product = await seedProduct({ previewEndsAt: previewTimes.searched() });
    await seedSearch(product, new Date());
    const [hidden] = await seedFound(product, 1, {
      lead: { status: "hidden", statusChangedAt: new Date() },
    });
    const found = [];

    for (const index of [1, 2, 3, 4, 5]) {
      found.push(
        ...(await seedFound(product, 1, {
          lead: {
            createdAt: new Date(LONG_AGO.getTime() + index),
            personKey: `https://linkedin.com/in/robin-${index}`,
          },
          person: undefined,
        })),
      );
    }

    await prisma.signalGrade.updateMany({ data: { gradedAt: new Date() } });
    const [ids, shown] = [found.map(({ id }) => ({ id })), found.slice(0, 4)];

    await expect(read()).resolves.toMatchObject({
      leads: shown.map(({ id }) => ({ id })),
      status: "searching",
    });

    await prisma.lead.update({ where: { id: hidden?.id }, data: { statusChangedAt: LONG_AGO } });
    await expect(read()).resolves.toMatchObject({ leads: ids, status: "done" });
  });

  it("goes on while the company of somebody who seems not to match is looked up", async () => {
    const product = await seedProduct({
      previewEndsAt: previewTimes.searched(),
      targetLocations: ["Germany"],
    });
    await seedSearch(product, new Date());
    const [abroad] = await seedFound(product, 1, {
      lead: { createdAt: new Date() },
      person: { ...LOOKED_UP, location: "Toronto, Canada" },
    });
    await prisma.signalGrade.updateMany({ data: { gradedAt: new Date() } });

    await expect(read()).resolves.toMatchObject({ leads: [], status: "searching" });

    await prisma.lead.update({ where: { id: abroad?.id }, data: { status: "rejected" } });
    await expect(read()).resolves.toMatchObject({ leads: [{ id: abroad?.id }], status: "done" });
  });

  it("leaves out who turned out not to match the targeting", async () => {
    const product = await seedProduct({
      previewEndsAt: previewTimes.ended(),
      targetLocations: ["Germany"],
    });
    await seedSearch(product, new Date());
    const [abroad] = await seedFound(product, 1, {
      person: { ...LOOKED_UP, location: "Toronto, Canada" },
    });
    const [atHome] = await seedFound(product, 1, {
      lead: { createdAt: undefined },
      person: { ...LOOKED_UP, location: "Berlin, Germany" },
    });

    const preview = await read();

    expect(preview?.leads.map(({ id }) => id)).toEqual([atHome?.id]);
    expect(preview?.leads.map(({ id }) => id)).not.toContain(abroad?.id);
  });

  it("tells a search that found nobody from one that never ran, days later too", async () => {
    const previewEndsAt = endWhenStartedAgo(3 * time.ONE_DAY);
    const product = await seedProduct({ previewEndsAt });

    await expect(read()).resolves.toMatchObject({
      retryAt: previewEndsAt.toISOString(),
      status: "failed",
    });

    const queryId = await seedSearch(product, null);
    await expect(read()).resolves.toMatchObject({ retryAt: null, status: "failed" });

    await prisma.signalQuery.update({ where: { id: queryId }, data: { lastRunAt: new Date() } });
    await expect(read()).resolves.toMatchObject({ leads: [], retryAt: null, status: "done" });
  });

  it.each(["GET", "POST"])("lets only the owner %s it", async (method) => {
    await seedProduct({ previewEndsAt: previewTimes.searching() });

    await expectRefusal(
      await web(await seedUser(), method, pathOf()),
      httpStatus.NOT_FOUND,
      errors.NOT_FOUND,
    );
    await expectRefusal(
      await web(organization.admin, method, pathOf()),
      httpStatus.PAYMENT_REQUIRED,
      errors.ORGANIZATION_ACCESS_RESTRICTED,
    );

    await subscribePaying(organization.organizationId);
    await expectRefusal(
      await web(organization.admin, method, pathOf()),
      httpStatus.FORBIDDEN,
      errors.FORBIDDEN,
    );

    await endPlan(organization);
    await expectRefusal(
      await web(organization.owner, method, pathOf()),
      httpStatus.PAYMENT_REQUIRED,
      errors.ORGANIZATION_ACCESS_RESTRICTED,
    );
  });
});

describe("rejecting a lead before payment (integration)", () => {
  it("rejects a lead of the preview with a reason, also days later, and takes it back", async () => {
    const product = await seedProduct({ previewEndsAt: endWhenStartedAgo(3 * time.ONE_DAY) });
    const [lead] = await seedFound(product, 1);
    const leadId = lead?.id ?? "";
    const locked = { companyWebsite: null, messages: [], profileUrl: null, signals: [] };

    const rejected = await decide("PUT", leadId);
    expect(LeadResponseSchema.parse(await rejected.json()).data).toMatchObject({
      ...locked,
      rejectionCode: "wrong_role",
      status: "rejected",
    });
    await expect(read()).resolves.toMatchObject({
      leads: [{ id: leadId, rejectionCode: "wrong_role", status: "rejected" }],
    });

    const undone = await decide("DELETE", leadId);
    expect(LeadResponseSchema.parse(await undone.json()).data).toMatchObject({
      ...locked,
      rejectionCode: null,
      status: "new",
    });
    expect(sentJobs.map(({ type }) => type)).not.toContain("lead.enrich");
  });

  it("lets a rejection lower similar leads, and an undo raise them again, at no cost", async () => {
    const product = await seedProduct({ previewEndsAt: previewTimes.ended() });
    const role = { person: { ...LOOKED_UP, role: "Consultant" } };
    const [first, second, similar] = await seedFound(product, 3, role);
    await prisma.signalGrade.updateMany({
      where: { leadId: similar?.id },
      data: { filterReason: "like_rejected", fit: 80, gradedAt: new Date(), intent: 90, score: 78 },
    });
    await decide("PUT", first?.id ?? "");
    await decide("PUT", second?.id ?? "");

    await decide("DELETE", first?.id ?? "");
    await deliverJobs(sentJobs.splice(0));

    await expect(repositories.lead.findById(similar?.id ?? "")).resolves.toMatchObject({
      topScore: 86,
    });
    await expect(prisma.providerUsage.count({ where: { productId: product.id } })).resolves.toBe(0);
  });

  it.each(["PUT", "DELETE"] as const)(
    "refuses to %s for a lead outside the preview, another person and an ended plan",
    async (method) => {
      const locked = [httpStatus.PAYMENT_REQUIRED, errors.ORGANIZATION_ACCESS_RESTRICTED] as const;
      const product = await seedProduct({ previewEndsAt: previewTimes.ended() });
      const leads = await seedFound(product, 6);
      const [inPreview = "", sixth = ""] = [leads[0]?.id, leads[5]?.id];

      await expectRefusal(await decide(method, sixth), ...locked);
      await expectRefusal(await decide(method, randomUUID()), ...locked);
      await expectRefusal(await decide(method, inPreview, organization.admin), ...locked);
      await expectRefusal(
        await decide(method, inPreview, await seedUser()),
        httpStatus.NOT_FOUND,
        errors.NOT_FOUND,
      );

      await prisma.product.update({ where: { id: product.id }, data: { previewEndsAt: null } });
      await expectRefusal(await decide(method, inPreview), ...locked);

      await prisma.product.update({
        where: { id: product.id },
        data: { previewEndsAt: previewTimes.searching() },
      });
      await subscribePaying(organization.organizationId);
      await endPlan(organization);
      await expectRefusal(await decide(method, inPreview), ...locked);

      const statuses = await prisma.lead.findMany({ select: { status: true } });
      expect(new Set(statuses.map(({ status }) => status))).toEqual(new Set(["new"]));
    },
  );
});
