import { type LeadStatus, type Prisma, prisma, repositories } from "@huglead/db";
import { httpStatus, time } from "@huglead/shared/constants";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import { consumeEngineBatch } from "../../src/engine/consumer.js";
import { applyTargetingJob } from "../../src/engine/jobs/apply-targeting.job.js";
import { buildProfileJob } from "../../src/engine/jobs/build-profile.job.js";
import type { EngineMessage, EngineMessageOf } from "../../src/engine/messages.js";
import { profileHash } from "../../src/engine/person.js";
import { previewConstants } from "../../src/engine/preview/constants.js";
import { storeSignals } from "../../src/engine/signals.js";
import { subscribeProduct } from "../../src/engine/subscriptions.js";
import { env } from "../../src/env.js";
import { claimOnce } from "../../src/lib/claims.js";
import {
  failNextSend,
  jobDelays,
  sentJobs,
  env as workerEnv,
} from "../helpers/cloudflare-workers.js";
import { batchOf, delivery, outcomes } from "../helpers/engine-batch.js";
import { deliverDraft, type LeadSeed, seedLead, storedLead } from "../helpers/engine-leads.js";
import { RETRIED } from "../helpers/engine-poll.js";
import { answerModel, deliverJobs } from "../helpers/engine-profile.js";
import {
  deliverGradeJobs,
  memorySource,
  newSignal,
  phraseQuery,
  resetEngine,
  seedReadySubscriber,
  type Subscriber,
} from "../helpers/engine-source.js";
import { answerFetch, installFetchRoutes, routeFetch } from "../helpers/fetch-routes.js";
import { answerGrades } from "../helpers/grader.js";
import { serveWriter, writes } from "../helpers/lead-writer.js";
import { previewTimes, seedUnpaid, subscribePaying } from "../helpers/preview.js";
import { NO_TARGETS } from "../helpers/targets.js";

const COMPANY_URL = "https://treg.to/call/treg.companies.enrich";
const DOMAIN = "orbit.example";
const ORBIT = {
  name: "Orbit Labs",
  domain: DOMAIN,
  website: null,
  linkedin_url: null,
  industry: "Software Development",
  company_type: "Privately Held",
  employees: "51-200",
  location: "Berlin, Germany",
  country: "DE",
  description: null,
};
const TARGETS = {
  targetCompanySizes: ["51-200"],
  targetCompanyTypes: ["Private company"],
  targetIndustries: ["Software"],
  targetLocations: ["Germany"],
  targetTitles: ["Operations manager"],
};
const NOTHING_CHANGED: Omit<EngineMessageOf<"targeting.apply">, "productId"> = {
  type: "targeting.apply",
  addedCompetitors: [],
  addedKeywords: [],
  changedAt: new Date(0).toISOString(),
  haveTargetsChanged: false,
  removedCompetitors: [],
  removedKeywords: [],
};

type ProductChange = Prisma.ProductUncheckedUpdateInput;

let product: Subscriber;

async function change(data: ProductChange): Promise<void> {
  await prisma.product.update({ where: { id: product.id }, data });
}

function answerCompany(output: object = {}): Request[] {
  return answerFetch(COMPANY_URL, () =>
    Response.json({ output: { ...ORBIT, ...output }, raw: {} }),
  );
}

async function seedAtOrbit({ person, ...seed }: LeadSeed = {}) {
  const { id: companyId } = await repositories.company.findOrCreate({ domain: DOMAIN });

  return seedLead(product, {
    ...seed,
    person: { companyId, company: "Orbit", enrichedAt: new Date(), ...person },
  });
}

async function seedHidden(company: Partial<Prisma.CompanyUncheckedCreateInput>, seed?: LeadSeed) {
  const { id: companyId } = await prisma.company.create({
    data: { domain: `${randomUUID()}.example`, enrichedAt: new Date(), ...company },
  });

  return seedLead(product, {
    ...seed,
    lead: { status: "hidden", ...seed?.lead },
    person: { companyId, ...seed?.person },
  });
}

async function deliver(
  message: EngineMessage,
  attempts = 1,
): Promise<ReturnType<typeof outcomes.get>> {
  const id = randomUUID();
  await consumeEngineBatch(batchOf(delivery(id, message, attempts)));

  return outcomes.get(id);
}

async function enrich(leadId: string) {
  return deliver({ type: "lead.enrich", leadId });
}

async function applyChange() {
  return deliver({ ...NOTHING_CHANGED, productId: product.id });
}

async function statusOf(leadId: string): Promise<LeadStatus> {
  return (await storedLead(leadId)).status;
}

function onceHidden(run: () => Promise<void>): void {
  const update = repositories.lead.updateIfStatus.bind(repositories.lead);
  let wasHidden = false;

  vi.spyOn(repositories.lead, "updateIfStatus").mockImplementation(async (...input) => {
    const [, , data] = input;
    const isUpdated = await update(...input);

    if (data.status === "hidden" && !wasHidden) {
      wasHidden = true;
      await run();
    }

    return isUpdated;
  });
}

function enrichJobs(): Array<EngineMessageOf<"lead.enrich">> {
  return sentJobs.filter((job) => job.type === "lead.enrich");
}

function drafts(): string[] {
  return sentJobs.flatMap((job) => (job.type === "lead.draft" ? [job.leadId] : []));
}

beforeEach(async () => {
  env.TREG_TOKEN = "treg-test-token";
  env.OPENROUTER_API_KEY = "openrouter-test-key";
  installFetchRoutes();
  await resetEngine();
  await prisma.company.deleteMany();
  product = await seedReadySubscriber("hidden-leads");
  await change(TARGETS);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

afterAll(async () => {
  await resetEngine();
  await prisma.company.deleteMany();
  await prisma.$disconnect();
});

describe("hiding a lead that does not match the targeting on D1 (integration)", () => {
  it.each<{ company?: object; exclusions?: string[]; person?: LeadSeed["person"]; what: string }>([
    {
      what: "in another country",
      company: { country: "FR", location: "Paris, France" },
      person: { location: "Lyon, France" },
    },
    { what: "in another industry", company: { industry: "Hospitals and Health Care" } },
    { what: "of another size", company: { employees: "10,001+ employees" } },
    { what: "of another type", company: { company_type: "Public Company" } },
    { what: "with an excluded name", exclusions: ["orbit labs"] },
    { what: "with an excluded website", exclusions: ["https://orbit.example"] },
  ])("hides a lead at a company $what, and writes no message", async (row) => {
    await change({ exclusions: row.exclusions ?? [] });
    const { id } = await seedAtOrbit({ person: row.person });
    const lookups = answerCompany(row.company);

    await expect(enrich(id)).resolves.toBe("acknowledged");

    await expect(storedLead(id)).resolves.toMatchObject({
      status: "hidden",
      messages: {},
      rejectionCode: null,
      rejectionReason: null,
    });
    expect(lookups).toHaveLength(1);
    expect(sentJobs).toEqual([]);
  });

  it.each<{ company?: object; person?: LeadSeed["person"]; what: string }>([
    { what: "everything fits" },
    {
      what: "only the person is in a target country",
      company: { country: "FR", location: null },
      person: { location: "Berlin, Germany" },
    },
    {
      what: "the vendor knows no fact",
      company: {
        country: null,
        location: null,
        industry: null,
        employees: null,
        company_type: null,
      },
    },
    {
      what: "no fact can be read",
      company: {
        country: "Atlantis",
        location: "Atlanta, Georgia",
        industry: "Basket weaving",
        employees: "several",
        company_type: "Partnership",
      },
    },
    {
      what: "a place ends in the code of a state and of another country",
      company: { country: null, location: "Los Angeles, California, CA" },
      person: { location: "Back Bay, Boston, MA" },
    },
    {
      what: "the vendor answers about another company",
      company: { domain: "other.example", country: "FR" },
    },
    {
      what: "the company does not have the name of the employer",
      company: { name: "Tern", country: "FR", location: null },
    },
    { what: "only the title is another one", person: { role: "Nurse" } },
  ])("keeps a lead and writes its message when $what", async ({ company, person }) => {
    const { id } = await seedAtOrbit({ person });
    answerCompany(company);

    await enrich(id);

    await expect(statusOf(id)).resolves.toBe("new");
    expect(drafts()).toEqual([id]);
  });

  it("hides nothing for a product without targets, not even an excluded company", async () => {
    await change({
      exclusions: ["orbit labs", DOMAIN],
      targetCompanySizes: [],
      targetCompanyTypes: [],
      targetIndustries: [],
      targetLocations: [],
      targetTitles: [],
    });
    const { id } = await seedAtOrbit({ person: { location: "Lyon, France" } });
    answerCompany({ country: "FR", industry: "Restaurants", employees: "1-10" });

    await enrich(id);

    await expect(statusOf(id)).resolves.toBe("new");
    expect(drafts()).toEqual([id]);
  });

  it("goes by the targeting as it is when the company is known, not as it was before", async () => {
    const { id: kept } = await seedAtOrbit();
    routeFetch(COMPANY_URL, async () => {
      await change({ targetLocations: ["France"] });
      return Response.json({ output: { ...ORBIT, country: "FR", location: null }, raw: {} });
    });

    await enrich(kept);

    await expect(statusOf(kept)).resolves.toBe("new");
    expect(drafts()).toEqual([kept]);
  });

  it("writes one message when the targeting changes at the moment the lead is hidden", async () => {
    const { id } = await seedAtOrbit();
    answerCompany({ country: "FR", location: null });
    onceHidden(async () => {
      await change({ targetLocations: ["France"] });
    });

    await enrich(id);
    expect(drafts()).toEqual([id]);
    await applyChange();

    await expect(statusOf(id)).resolves.toBe("new");
    expect(drafts()).toEqual([id]);
  });

  it("writes one message when the change itself brings the lead back first", async () => {
    const { id } = await seedAtOrbit();
    answerCompany({ country: "FR", location: null });
    onceHidden(async () => {
      await change({ targetLocations: ["France"] });
      await applyChange();
    });

    await enrich(id);

    await expect(statusOf(id)).resolves.toBe("new");
    expect(drafts()).toEqual([id]);
  });

  it("leaves a lead alone that the founder decided on, or that is gone, during the lookup", async () => {
    const { id: contacted } = await seedAtOrbit();
    const { id: gone } = await seedAtOrbit();
    routeFetch(COMPANY_URL, async () => {
      await prisma.lead.update({ where: { id: contacted }, data: { status: "contacted" } });
      await prisma.lead.delete({ where: { id: gone } });
      return Response.json({ output: { ...ORBIT, country: "FR", location: null }, raw: {} });
    });

    await enrich(contacted);
    await enrich(gone);

    await expect(statusOf(contacted)).resolves.toBe("contacted");
    await expect(prisma.lead.count()).resolves.toBe(1);
  });

  it("does nothing more for a hidden lead when its messages are delivered again", async () => {
    const { id } = await seedAtOrbit();
    const lookups = answerCompany({ country: "FR", location: null });
    await enrich(id);

    await expect(enrich(id)).resolves.toBe("acknowledged");
    await expect(deliver({ type: "lead.draft", leadId: id })).resolves.toBe("acknowledged");

    await expect(storedLead(id)).resolves.toMatchObject({ status: "hidden", messages: {} });
    expect(lookups).toHaveLength(1);
    expect(sentJobs).toEqual([]);
  });

  it("does not bring a hidden lead back for another signal of the same person", async () => {
    const authorProfileUrl = "https://reddit.com/user/robin";
    const { id } = await seedHidden(
      { country: "FR" },
      { lead: { personKey: authorProfileUrl }, person: { profileUrl: authorProfileUrl } },
    );
    const { query } = await subscribeProduct(phraseQuery(product, "late invoices"), new Date());
    sentJobs.length = 0;
    answerGrades();

    await storeSignals(query, [newSignal("another", { authorProfileUrl })], new Date());
    await deliverGradeJobs();

    await expect(prisma.lead.findMany({ select: { id: true, status: true } })).resolves.toEqual([
      { id, status: "hidden" },
    ]);
    expect(drafts()).toEqual([]);
  });
});

describe("hiding a lead while another one asks about its company on D1 (integration)", () => {
  const ABROAD = { location: "Toronto, Ontario, Canada" };

  async function enrichDuringLookup(answer: () => Response, person: LeadSeed["person"] = ABROAD) {
    const first = await seedAtOrbit({ person: { location: "Berlin, Germany" } });
    const second = await seedAtOrbit({ person });
    const lookups: Request[] = [];
    routeFetch(COMPANY_URL, async (request) => {
      lookups.push(request);

      if (lookups.length === 1) {
        await expect(enrich(second.id)).resolves.toBe("acknowledged");
      }

      return answer();
    });
    await enrich(first.id);

    return { first, lookups, second };
  }

  async function deliverWaiting(): Promise<void> {
    const [waiting, ...more] = enrichJobs();
    assert.ok(waiting !== undefined && more.length === 0);
    sentJobs.splice(sentJobs.indexOf(waiting), 1);
    expect(jobDelays.get(waiting)).toBe(60);
    await deliver(waiting);
  }

  it("waits for the answer instead of deciding without it", async () => {
    const answer = () => Response.json({ output: ORBIT, raw: {} });
    const { first, lookups, second } = await enrichDuringLookup(answer);
    await expect(statusOf(second.id)).resolves.toBe("new");
    expect(drafts()).toEqual([first.id]);

    await deliverWaiting();

    expect(lookups).toHaveLength(1);
    await expect(statusOf(second.id)).resolves.toBe("new");
    expect(drafts()).toEqual([first.id, second.id]);
    expect(enrichJobs()).toEqual([]);
  });

  it("writes no message for a lead whose company turns out to be another kind", async () => {
    const other = { ...ORBIT, employees: "10,001+" };
    const answer = () => Response.json({ output: other, raw: {} });
    const { first, second } = await enrichDuringLookup(answer, { location: "Berlin, Germany" });

    await deliverWaiting();

    await expect(statusOf(first.id)).resolves.toBe("hidden");
    await expect(statusOf(second.id)).resolves.toBe("hidden");
    expect(sentJobs).toEqual([]);
  });

  it("asks once itself when the other lookup failed, and then decides", async () => {
    const refuse = () => Response.json({ error: "invalid" }, { status: httpStatus.BAD_REQUEST });
    const { first, lookups, second } = await enrichDuringLookup(refuse);

    await deliverWaiting();

    expect(lookups).toHaveLength(2);
    await expect(statusOf(first.id)).resolves.toBe("new");
    await expect(statusOf(second.id)).resolves.toBe("hidden");
    expect(enrichJobs()).toEqual([]);
  });

  it("stops waiting for a lookup that never ends", async () => {
    const lookups = answerCompany();
    const { id, person } = await seedAtOrbit({ person: { location: "Berlin, Germany" } });
    await claimOnce(`engine:company:${String(person?.companyId)}`, time.ONE_DAY);
    await enrich(id);
    let waits = 0;

    while (enrichJobs().length > 0 && waits < 20) {
      waits += 1;
      await deliverWaiting();
    }

    expect(waits).toBe(6);
    expect(lookups).toEqual([]);
    await expect(statusOf(id)).resolves.toBe("new");
    expect(drafts()).toEqual([id]);
  });

  it("does not start counting again when it waits for the person in between", async () => {
    const { id, person } = await seedAtOrbit({ person: { enrichedAt: null } });
    const profileUrl = String(person?.profileUrl);
    await claimOnce(`engine:enrich:${profileHash(profileUrl)}`, time.ONE_DAY);
    const waiting = { type: "lead.enrich", leadId: id, companyWaits: 5 } as const;

    await deliver(waiting);

    expect(sentJobs).toEqual([waiting]);
  });

  it("does not wait for a product without targets", async () => {
    await change(NO_TARGETS);

    const { first, lookups, second } = await enrichDuringLookup(() =>
      Response.json({ output: ORBIT, raw: {} }),
    );

    expect(lookups).toHaveLength(1);
    expect(sentJobs).toEqual([
      { type: "lead.draft", leadId: second.id },
      { type: "lead.draft", leadId: first.id },
    ]);
  });
});

describe("hiding a lead during a preview on D1 (integration)", () => {
  it("looks up the one that takes its place among the five, and nobody else", async () => {
    const unpaid = await seedUnpaid({ ...TARGETS, previewEndsAt: previewTimes.searching() });
    const at = (index: number) => new Date(Date.now() + index);
    const { id: companyId } = await prisma.company.create({
      data: { country: "CA", domain: "north.example", enrichedAt: new Date() },
    });
    const { id: elsewhere } = await seedLead(unpaid, {
      lead: { createdAt: at(0) },
      person: { companyId, enrichedAt: new Date(), location: "Toronto, Canada" },
    });
    const { id: companyAtHome } = await repositories.company.findOrCreate({ domain: DOMAIN });

    for (const index of [1, 2, 3, 4]) {
      await seedLead(unpaid, {
        lead: { createdAt: at(index) },
        person: { companyId: companyAtHome, enrichedAt: new Date() },
      });
    }

    const { id: next } = await seedLead(unpaid, { lead: { createdAt: at(5) } });
    await seedLead(unpaid, { lead: { createdAt: at(6) } });

    await enrich(elsewhere);

    await expect(statusOf(elsewhere)).resolves.toBe("hidden");
    expect(enrichJobs().map(({ leadId }) => leadId)).toEqual([next]);

    sentJobs.length = 0;
    await enrich(elsewhere);

    expect(enrichJobs().map(({ leadId }) => leadId)).toEqual([next]);
  });

  it("still hides who lives elsewhere when no money is left for the company", async () => {
    const unpaid = await seedUnpaid({
      previewEndsAt: previewTimes.searching(),
      targetLocations: ["Germany"],
    });
    const lookups = answerCompany();
    const { id: companyId } = await repositories.company.findOrCreate({ domain: DOMAIN });
    const { id } = await seedLead(unpaid, {
      person: { companyId, enrichedAt: new Date(), location: "Toronto, Canada" },
    });
    vi.spyOn(repositories.providerUsage, "reserveCost").mockResolvedValue(null);

    await expect(enrich(id)).resolves.toBe("acknowledged");

    await expect(statusOf(id)).resolves.toBe("hidden");
    expect(lookups).toEqual([]);
  });

  it("waits for money another call holds, and hides only once it gives up", async () => {
    const unpaid = await seedUnpaid({
      previewEndsAt: previewTimes.searching(),
      targetLocations: ["Germany"],
    });
    const { id: companyId } = await repositories.company.findOrCreate({ domain: DOMAIN });
    const { id: leadId } = await seedLead(unpaid, {
      person: { companyId, enrichedAt: new Date(), location: "Toronto, Canada" },
    });
    const { id: next } = await seedLead(unpaid);
    vi.spyOn(repositories.providerUsage, "reserveCost").mockResolvedValue(null);
    vi.spyOn(repositories.providerUsage, "costOfUnpaidRun").mockResolvedValue({
      reservedMicros: 1,
      settledMicros: 0,
    });

    await expect(enrich(leadId)).resolves.toEqual({
      retryAfterSeconds: previewConstants.busyRetrySeconds,
    });
    await expect(statusOf(leadId)).resolves.toBe("new");

    await deliver({ type: "lead.enrich", leadId }, previewConstants.busyTries);

    await expect(statusOf(leadId)).resolves.toBe("hidden");
    expect(enrichJobs().map((job) => job.leadId)).toEqual([next]);
  });
});

describe("paying after a preview that hid leads on D1 (integration)", () => {
  const { sources } = memorySource();
  const ABROAD = { enrichedAt: new Date(), location: "Toronto, Ontario, Canada" };

  async function hiddenInPreview(domains: readonly string[]) {
    const unpaid = await seedUnpaid({
      ...TARGETS,
      onboardingStep: "payment",
      previewEndsAt: previewTimes.searching(),
    });
    const leadIds: string[] = [];
    env.TREG_TOKEN = undefined;

    for (const domain of domains) {
      const { id: companyId } = await repositories.company.findOrCreate({ domain });
      const { id } = await seedLead(unpaid, { person: { ...ABROAD, companyId } });
      await enrich(id);
      await expect(statusOf(id)).resolves.toBe("hidden");
      leadIds.push(id);
    }

    expect(sentJobs).toEqual([]);
    env.TREG_TOKEN = "treg-test-token";
    await subscribePaying(unpaid.organizationId);
    await prisma.product.update({ where: { id: unpaid.id }, data: { status: "building" } });
    answerModel({});

    return { leadIds, unpaid };
  }

  async function build({ id: productId }: Subscriber) {
    return deliverJobs([{ type: "profile.build", productId }], {
      "profile.build": async () => (message) => buildProfileJob(message, sources),
    });
  }

  it("gives the customer a lead whose company turns out to be in a chosen country", async () => {
    const { leadIds, unpaid } = await hiddenInPreview([DOMAIN, "other.example"]);
    const [home = "", abroad = ""] = leadIds;
    const lookups: string[] = [];
    routeFetch(COMPANY_URL, async (request) => {
      const { domain } = z.object({ domain: z.string() }).parse(await request.json());
      lookups.push(domain);
      const place = domain === DOMAIN ? {} : { country: "CA", location: "Toronto, Canada" };
      return Response.json({ output: { ...ORBIT, domain, ...place }, raw: {} });
    });

    await expect(build(unpaid)).resolves.toEqual(["acknowledged"]);

    expect(lookups).toEqual([]);
    expect(
      enrichJobs()
        .map(({ leadId }) => leadId)
        .toSorted(),
    ).toEqual(leadIds.toSorted());
    await deliverJobs(enrichJobs());
    expect(lookups.toSorted()).toEqual([DOMAIN, "other.example"]);
    await expect(statusOf(abroad)).resolves.toBe("hidden");
    expect(drafts()).toEqual([home]);

    serveWriter(writes([{ channel: "reply", text: "A fixed reminder date per invoice helps." }]));
    await deliverDraft(home);
    await expect(storedLead(home)).resolves.toMatchObject({
      status: "ready",
      messages: { reply: { text: "A fixed reminder date per invoice helps." } },
    });
  });

  it("queues one job per lead when the build is delivered again", async () => {
    const { leadIds, unpaid } = await hiddenInPreview([DOMAIN, "other.example"]);
    const { id: waiting } = await seedLead(unpaid);
    const send = workerEnv.JOBS.sendBatch.bind(workerEnv.JOBS);
    let isQueueDown = true;
    vi.spyOn(workerEnv.JOBS, "sendBatch").mockImplementation(async (messages) => {
      const batch = [...messages];

      if (isQueueDown && batch.some(({ body }) => body.type === "lead.enrich")) {
        throw new Error("Queue is down");
      }

      return send(batch);
    });

    await expect(build(unpaid)).resolves.toEqual([RETRIED]);
    expect(enrichJobs()).toEqual([]);
    isQueueDown = false;

    await expect(build(unpaid)).resolves.toEqual(["acknowledged"]);
    await expect(build(unpaid)).resolves.toEqual(["acknowledged"]);

    expect(
      enrichJobs()
        .map(({ leadId }) => leadId)
        .toSorted(),
    ).toEqual([...leadIds, waiting].toSorted());
  });
});

describe("a changed targeting and the leads it hid on D1 (integration)", () => {
  it.each<{ change: ProductChange; company: object; what: string }>([
    { what: "place", company: { country: "FR" }, change: { targetLocations: ["Europe"] } },
    {
      what: "industry",
      company: { industry: "Hospitals" },
      change: { targetIndustries: ["Software", "Healthcare"] },
    },
    { what: "size", company: { size: "1-10" }, change: { targetCompanySizes: ["1-10"] } },
    {
      what: "type",
      company: { type: "Public Company" },
      change: { targetCompanyTypes: ["Other"] },
    },
    { what: "exclusion", company: { name: "Tern" }, change: { exclusions: ["Heron"] } },
    {
      what: "whole targeting",
      company: { country: "FR", size: "1-10" },
      change: {
        targetCompanySizes: [],
        targetCompanyTypes: [],
        targetIndustries: [],
        targetLocations: [],
        targetTitles: [],
      },
    },
  ])("brings a lead back once its $what fits, with stored facts and one message", async (row) => {
    await change({ exclusions: ["Tern"] });
    const { id } = await seedHidden(row.company);
    const { id: other } = await seedHidden({ country: "JP", size: "5001-10000" });
    const clearsAll = row.what === "whole targeting";

    await applyChange();
    await expect(statusOf(id)).resolves.toBe("hidden");
    await change(row.change);
    await applyChange();
    await applyChange();

    await expect(statusOf(id)).resolves.toBe("new");
    await expect(statusOf(other)).resolves.toBe(clearsAll ? "new" : "hidden");
    expect(drafts().toSorted()).toEqual((clearsAll ? [id, other] : [id]).toSorted());
    await expect(prisma.providerUsage.count()).resolves.toBe(0);
  });

  it("queues one message per lead when two changes are handled at the same moment", async () => {
    const leads = [await seedHidden({ country: "FR" }), await seedHidden({ country: "FR" })];
    await change({ targetLocations: ["France"] });

    await Promise.all([applyChange(), applyChange(), applyChange()]);

    expect(drafts().toSorted()).toEqual(leads.map(({ id }) => id).toSorted());
  });

  it("checks every hidden lead, however many there are, and those of no other product", async () => {
    const count = 120;
    const { id: companyId } = await prisma.company.create({
      data: { domain: "far.example", country: "FR" },
    });
    const { id: personId } = await prisma.person.create({
      data: { profileUrl: "https://linkedin.com/in/robin", companyId },
    });
    const other = await seedReadySubscriber("other");
    const hidden = { personId, status: "hidden", topScore: 80, messages: {} } as const;
    await prisma.lead.createMany({
      data: [
        ...Array.from({ length: count }, () => ({
          ...hidden,
          organizationId: product.organizationId,
          productId: product.id,
          personKey: randomUUID(),
        })),
        {
          ...hidden,
          organizationId: other.organizationId,
          productId: other.id,
          personKey: randomUUID(),
        },
      ],
    });
    await change({ targetLocations: ["France"] });

    await applyChange();

    await expect(
      prisma.lead.count({ where: { productId: product.id, status: "new" } }),
    ).resolves.toBe(count);
    await expect(
      prisma.lead.count({ where: { productId: other.id, status: "hidden" } }),
    ).resolves.toBe(1);
    expect(new Set(drafts()).size).toBe(count);
    expect(drafts()).toHaveLength(count);
  });

  it("never hides a lead that is already shown", async () => {
    const { id } = await seedHidden({ country: "DE" }, { lead: { status: "ready" } });
    await change({ targetLocations: ["Japan"] });

    await applyChange();

    await expect(statusOf(id)).resolves.toBe("ready");
  });

  it("hides the lead again and retries when its message cannot be queued", async () => {
    const { id } = await seedHidden({ country: "FR" });
    await change({ targetLocations: ["France"] });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    failNextSend(new Error("Queue is down"));

    await expect(applyChange()).resolves.toMatchObject({ retryAfterSeconds: expect.any(Number) });
    await expect(statusOf(id)).resolves.toBe("hidden");
    expect(sentJobs).toEqual([]);

    await expect(applyChange()).resolves.toBe("acknowledged");
    expect(drafts()).toEqual([id]);
  });

  it("does nothing for a product that is gone, or that goes while its leads are checked", async () => {
    const message = { ...NOTHING_CHANGED, productId: product.id };
    await seedHidden({ country: "FR" });
    await change({ targetLocations: ["France"] });
    const list = repositories.lead.listNextByStatus.bind(repositories.lead);
    vi.spyOn(repositories.lead, "listNextByStatus").mockImplementationOnce(async (...input) => {
      const leads = await list(...input);
      await prisma.product.delete({ where: { id: message.productId } });
      return leads;
    });

    await expect(applyTargetingJob(message)).resolves.toBeUndefined();
    await expect(applyTargetingJob(message)).resolves.toBeUndefined();

    expect(sentJobs).toEqual([]);
  });
});
