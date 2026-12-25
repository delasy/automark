import { prisma, repositories, type SignalKind } from "@huglead/db";
import { httpStatus, time } from "@huglead/shared/constants";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { engineConstants } from "../../src/engine/constants.js";
import { consumeEngineBatch } from "../../src/engine/consumer.js";
import { companiesOf } from "../../src/engine/enrichment/company.js";
import { personKey } from "../../src/engine/person.js";
import type { NewSignal } from "../../src/engine/sources/adapter.js";
import { env } from "../../src/env.js";
import { sentJobs, env as workerEnv } from "../helpers/cloudflare-workers.js";
import { batchOf, delivery, outcomes } from "../helpers/engine-batch.js";
import {
  newSignal,
  resetEngine,
  seedSubscriber,
  type Subscriber,
} from "../helpers/engine-source.js";
import { answerFetch, installFetchRoutes, routeFetch } from "../helpers/fetch-routes.js";
import { endPlan } from "../helpers/organization-roster.js";
import { costRows, previewTimes, seedUnpaid, subscribePaying } from "../helpers/preview.js";

const PERSON_URL = "https://api.context.dev/v1/people/enrich";
const EMPLOYEES_URL = "https://api.context.dev/v1/people/search";
const COMPANY_URL = "https://treg.to/call/treg.companies.enrich";
const PAGES_URL = "https://treg.to/call/harvestapi.linkedin.company.search?search=";
const OPERATION = "treg.companies.enrich";
const PAGE = "https://linkedin.com/company/orbit";
const { maxCostMicros, monthlyMaxMicros } = engineConstants.companyLookup;

const ORBIT = {
  name: "Orbit Labs, Inc.",
  domain: "orbit.example",
  website: "https://www.orbit.example/",
  linkedin_url: "https://www.linkedin.com/company/Orbit/",
  industry: "Software\u200B Development",
  company_type: "Privately Held",
  employees: 42,
  location: "Lisbon",
  country: "PT",
  description: "Invented tools for small teams",
};
const ORBIT_FACTS = {
  name: "Orbit Labs, Inc.",
  industry: "Software Development",
  size: "42",
  location: "Lisbon",
  country: "PT",
};
const NO_COMPANY = { ...ORBIT, name: null, domain: null, website: null, linkedin_url: null };

let product: Subscriber;

function answerPerson(organization: { domain?: string; name?: string } | null): Request[] {
  return answerFetch(PERSON_URL, () =>
    Response.json({
      match: {
        status: "candidate",
        score: 95,
        person: {
          name: { full: "Robin Orbit" },
          current_role: organization === null ? null : { title: "Head of Ops", organization },
        },
      },
    }),
  );
}

function answerCompany(output: unknown = ORBIT, costMicros = 1_000): Request[] {
  return answerFetch(COMPANY_URL, () =>
    Response.json({ output, raw: {} }, { headers: { "X-Treg-Cost-Micro": String(costMicros) } }),
  );
}

function answerPages(search: string, names: readonly string[] = [search]): Request[] {
  const elements = names.map((name, index) => ({
    name,
    universalName: index === 0 ? "orbit" : `orbit-${String(index)}`,
  }));

  return answerFetch(`${PAGES_URL}${encodeURIComponent(search).replace("%20", "+")}&page=1`, () =>
    Response.json({ elements }, { headers: { "X-Treg-Cost-Micro": "4000" } }),
  );
}

async function seedLead(signal: Partial<NewSignal>, owner = product, kind?: SignalKind) {
  const topSignal = await prisma.signal.create({
    data: {
      ...newSignal(randomUUID(), { ...signal, ...(kind !== undefined && { kind }) }),
      source: "linkedin",
    },
  });

  return prisma.lead.create({
    data: {
      organizationId: owner.organizationId,
      productId: owner.id,
      personKey: personKey(topSignal),
      topSignalId: topSignal.id,
      topScore: 80,
      messages: {},
    },
  });
}

async function seedPersonLead(slug: string, owner = product) {
  return seedLead({ authorProfileUrl: `https://linkedin.com/in/${slug}` }, owner);
}

async function enrich({ id: leadId }: { id: string }, attempt = 1) {
  const id = randomUUID();
  await consumeEngineBatch(batchOf(delivery(id, { type: "lead.enrich", leadId }, attempt)));
  return outcomes.get(id);
}

async function companyOf({ id }: { id: string }) {
  const lead = await repositories.lead.findById(id);
  return lead === null ? undefined : (await companiesOf([lead])).get(id);
}

beforeEach(async () => {
  env.CONTEXT_DEV_API_KEY = "context-test-key";
  env.TREG_TOKEN = "treg-test-token";
  installFetchRoutes();
  await resetEngine();
  await prisma.company.deleteMany();
  product = await seedSubscriber("company-facts");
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

describe("looking up the company behind a lead on D1 (integration)", () => {
  it("looks an employer up once, within the ceiling, and reuses it for every lead and organization", async () => {
    answerPerson({ name: "Orbit", domain: "www.orbit.example" });
    const lookups = answerCompany();
    const first = await seedPersonLead("robin");
    const second = await seedPersonLead("sam");
    const elsewhere = await seedPersonLead("kim", await seedSubscriber("company-reader"));

    for (const lead of [first, second, elsewhere]) {
      await expect(enrich(lead)).resolves.toBe("acknowledged");
      await expect(companyOf(lead)).resolves.toMatchObject({
        ...ORBIT_FACTS,
        domain: "orbit.example",
        linkedinUrl: PAGE,
      });
    }

    expect(lookups).toHaveLength(1);
    await expect(lookups[0]?.json()).resolves.toEqual({ domain: "orbit.example" });
    expect(lookups[0]?.headers.get("X-Treg-Route-Max-Cost")).toBe(
      String(maxCostMicros / 1_000_000),
    );
    expect(sentJobs.map(({ type }) => type)).toEqual(["lead.draft", "lead.draft", "lead.draft"]);
    await expect(
      prisma.providerUsage.findMany({ where: { operation: OPERATION } }),
    ).resolves.toMatchObject([{ productId: product.id, units: 1, costMicros: 1_000 }]);
  });

  it("pays for one lookup when a second lead of the company arrives during the first", async () => {
    answerPerson({ name: "Orbit", domain: "orbit.example" });
    const first = await seedPersonLead("robin");
    const second = await seedPersonLead("sam");
    const lookups: Request[] = [];
    routeFetch(COMPANY_URL, async (request) => {
      lookups.push(request);
      await expect(enrich(second)).resolves.toBe("acknowledged");
      return Response.json({ output: ORBIT, raw: {} });
    });

    await enrich(first);

    expect(lookups).toHaveLength(1);
    await expect(companyOf(second)).resolves.toMatchObject(ORBIT_FACTS);
  });

  it("looks up no employer for a lead that is deleted meanwhile", async () => {
    const lead = await seedPersonLead("robin");
    routeFetch(PERSON_URL, async () => {
      await prisma.lead.delete({ where: { id: lead.id } });
      return Response.json({ match: null });
    });
    const lookups = answerCompany();

    await expect(enrich(lead)).resolves.toBe("acknowledged");

    await expect(prisma.lead.count()).resolves.toBe(0);
    expect(lookups).toEqual([]);
  });

  it("looks up the LinkedIn page behind a job opening, not a website guessed from the name", async () => {
    answerFetch(EMPLOYEES_URL, () => Response.json({ results: [] }));
    const lookups = answerCompany();
    const opening = {
      companyDomain: "other-orbit.example",
      companyName: "Orbit",
      parentUrl: "https://www.linkedin.com/company/orbit",
    };
    const lead = await seedLead(opening, product, "hiring");

    await enrich(lead);

    await expect(lookups[0]?.json()).resolves.toEqual({ linkedin_url: PAGE });
    await expect(companyOf(lead)).resolves.toMatchObject({
      ...ORBIT_FACTS,
      domain: "orbit.example",
    });
  });

  it("finds the page of an employer named in the headline, and pays for that once", async () => {
    answerPerson(null);
    const searches = answerPages("Orbit Labs", ["Orbit Labs", "Orbit Studio"]);
    const lookups = answerCompany();
    const lead = await seedLead({
      authorHeadline: "Head of Ops at Orbit Labs, Inc.",
      authorProfileUrl: "https://linkedin.com/in/robin",
    });

    await enrich(lead);
    await enrich(lead);

    expect(searches).toHaveLength(1);
    expect(lookups).toHaveLength(1);
    await expect(lookups[0]?.json()).resolves.toEqual({ linkedin_url: PAGE });
    await expect(companyOf(lead)).resolves.toMatchObject(ORBIT_FACTS);
    await expect(
      prisma.providerUsage.findMany({
        where: { operation: OPERATION },
        orderBy: { costMicros: "asc" },
      }),
    ).resolves.toMatchObject([
      { productId: product.id, costMicros: 1_000 },
      { productId: product.id, costMicros: 4_000 },
    ]);
  });

  it.each([
    { pages: "two pages have its name", names: ["Orbit", "ORBIT Inc"], sameName: 2 },
    { pages: "no page has its name", names: ["Orbit Studio"], sameName: 0 },
  ])(
    "leaves an employer known by name unknown when $pages, a repeat is free",
    async ({ names, sameName }) => {
      const log = vi.spyOn(console, "log");
      answerPerson({ name: "Orbit" });
      const searches = answerPages("Orbit", names);
      const lookups = answerCompany();
      const lead = await seedPersonLead("robin");

      await enrich(lead);
      await enrich(lead);

      const keys = searches.map(({ headers }) => headers.get("Idempotency-Key"));
      expect(keys).toEqual([expect.any(String), keys[0]]);
      expect(log).toHaveBeenCalledWith(
        JSON.stringify({
          message: "company_name_unclear",
          productId: product.id,
          pages: names.length,
          sameName,
        }),
      );
      expect(lookups).toEqual([]);
      await expect(prisma.company.count()).resolves.toBe(0);
      await expect(prisma.providerUsage.count({ where: { operation: OPERATION } })).resolves.toBe(
        1,
      );
    },
  );

  it("asks for the page of one name once at a time, and again after a refusal", async () => {
    answerPerson({ name: "Orbit" });
    const first = await seedPersonLead("robin");
    const second = await seedPersonLead("sam");
    const searched: string[] = [];
    routeFetch(`${PAGES_URL}Orbit&page=1`, async ({ url }) => {
      searched.push(url);
      await enrich(second);
      return new Response(null, { status: httpStatus.PAYMENT_REQUIRED });
    });

    await expect(enrich(first)).resolves.toBe("acknowledged");
    expect(searched).toHaveLength(1);
    expect(sentJobs).toEqual([
      { type: "lead.enrich", leadId: second.id, companyWaits: 1 },
      { type: "lead.draft", leadId: first.id },
    ]);

    answerPages("Orbit");
    answerCompany();
    await enrich(second);
    await enrich(first);

    await expect(companyOf(first)).resolves.toMatchObject(ORBIT_FACTS);
    await expect(companyOf(second)).resolves.toMatchObject(ORBIT_FACTS);
  });

  it("asks nothing about a person whose employer nobody names", async () => {
    answerPerson(null);
    const searches = answerPages("Orbit");
    const lookups = answerCompany();

    await enrich(await seedPersonLead("robin"));

    expect([...searches, ...lookups]).toEqual([]);
  });

  it("does not search for an employer by name past the monthly ceiling", async () => {
    answerPerson({ name: "Orbit" });
    const searches = answerPages("Orbit");
    await prisma.providerUsage.create({
      data: {
        provider: "treg",
        operation: OPERATION,
        productId: product.id,
        units: 1,
        costMicros: monthlyMaxMicros,
      },
    });

    await enrich(await seedPersonLead("robin"));

    expect(searches).toEqual([]);
  });

  it("looks a company up during a preview at the preview's cost, and not again after payment", async () => {
    answerPerson({ name: "Orbit", domain: "orbit.example" });
    const lookups = answerCompany();
    const unpaid = await seedUnpaid({ previewEndsAt: previewTimes.searching() });
    const lead = await seedPersonLead("robin", unpaid);

    await enrich(lead);

    await expect(companyOf(lead)).resolves.toMatchObject(ORBIT_FACTS);
    const costs = (await costRows(unpaid.id)).filter(({ operation }) =>
      operation.endsWith(OPERATION),
    );
    expect(costs).toEqual([{ costMicros: 1_000, operation: `preview:${OPERATION}`, units: 1 }]);

    await subscribePaying(unpaid.organizationId);
    await enrich(lead);

    expect(lookups).toHaveLength(1);
  });

  it("finds an employer by name during a preview at the preview's cost alone", async () => {
    answerPerson({ name: "Orbit" });
    answerPages("Orbit");
    answerCompany();
    const unpaid = await seedUnpaid({ previewEndsAt: previewTimes.searching() });
    const lead = await seedPersonLead("robin", unpaid);

    await enrich(lead);

    await expect(companyOf(lead)).resolves.toMatchObject(ORBIT_FACTS);
    const costs = await costRows(unpaid.id);
    expect(costs).toEqual(
      expect.arrayContaining([
        { costMicros: 1_000, operation: `preview:${OPERATION}`, units: 1 },
        {
          costMicros: 4_000,
          operation: "preview:harvestapi.linkedin.company.search",
          units: 1,
        },
      ]),
    );
    expect(costs.every(({ operation }) => operation.startsWith("preview:"))).toBe(true);
  });

  it("waits seconds in a preview, not a minute, while another lead asks for the same name", async () => {
    answerPerson({ name: "Orbit" });
    const send = vi.spyOn(workerEnv.JOBS, "send");
    const unpaid = await seedUnpaid({ previewEndsAt: previewTimes.searching() });
    const first = await seedPersonLead("robin", unpaid);
    const second = await seedPersonLead("sam", unpaid);
    routeFetch(`${PAGES_URL}Orbit&page=1`, async () => {
      await enrich(second);
      return Response.json({ elements: [] });
    });

    await enrich(first);

    expect(send).toHaveBeenCalledWith(
      { type: "lead.enrich", leadId: second.id, companyWaits: 1 },
      { delaySeconds: 10 },
    );
  });

  it("asks once in a preview who works at a company, also when the lookup fails or repeats", async () => {
    const unpaid = await seedUnpaid({ previewEndsAt: previewTimes.searching() });
    const lead = await seedLead(
      { companyDomain: "orbit.example", companyName: "Orbit", parentUrl: PAGE },
      unpaid,
      "hiring",
    );
    const profileUrl = "https://linkedin.com/in/robin";
    const longAgo = new Date(Date.now() - 2 * engineConstants.personRefreshMs);
    await prisma.person.create({ data: { createdAt: longAgo, enrichedAt: longAgo, profileUrl } });
    const searches: Request[] = [];
    routeFetch(EMPLOYEES_URL, async (request) => {
      searches.push(request);
      await expect(enrich(lead)).resolves.toBe("acknowledged");
      return Response.json({
        results: [{ name: "Robin Orbit", profiles: [profileUrl], role: { title: "Owner" } }],
      });
    });
    answerCompany();
    answerFetch(PERSON_URL, () => new Response("", { status: httpStatus.SERVICE_UNAVAILABLE }));

    await expect(enrich(lead)).resolves.toMatchObject({ retryAfterSeconds: expect.any(Number) });
    answerPerson(null);
    await enrich(lead, 2);

    expect(searches).toHaveLength(1);
    await expect(repositories.lead.findById(lead.id)).resolves.toMatchObject({
      person: { profileUrl },
    });
  });

  it("does not ask again in a preview about a company where nobody was found", async () => {
    const unpaid = await seedUnpaid({ previewEndsAt: previewTimes.searching() });
    const lead = await seedLead(
      { companyDomain: "orbit.example", companyName: "Orbit", parentUrl: PAGE },
      unpaid,
      "hiring",
    );
    const searches = answerFetch(EMPLOYEES_URL, () => Response.json({ results: [] }));
    answerCompany();

    await enrich(lead);
    await enrich(lead);

    expect(searches).toHaveLength(1);
  });

  it("looks no company up once the plan has ended, also while the person is looked up", async () => {
    const paid = await seedUnpaid();
    await subscribePaying(paid.organizationId);
    const lead = await seedPersonLead("robin", paid);
    routeFetch(PERSON_URL, async () => {
      await endPlan(paid);
      return Response.json({
        match: {
          status: "candidate",
          score: 95,
          person: {
            name: { full: "Robin Orbit" },
            current_role: {
              title: "Head of Ops",
              organization: { domain: "orbit.example", name: "Orbit" },
            },
          },
        },
      });
    });
    const lookups = answerCompany();

    await expect(enrich(lead)).resolves.toBe("acknowledged");

    expect(lookups).toEqual([]);
    await expect(companyOf(lead)).resolves.toMatchObject({ enrichedAt: null });
  });

  it("asks again in a preview who works at a company when the search itself failed", async () => {
    const unpaid = await seedUnpaid({ previewEndsAt: previewTimes.searching() });
    const lead = await seedLead(
      { companyDomain: "orbit.example", companyName: "Orbit", parentUrl: PAGE },
      unpaid,
      "hiring",
    );
    const searches = answerFetch(
      EMPLOYEES_URL,
      () => new Response("", { status: httpStatus.SERVICE_UNAVAILABLE }),
    );
    answerCompany();

    await enrich(lead);
    await enrich(lead, 2);

    expect(searches).toHaveLength(2);
  });

  it("looks no company up when the money of the preview is spent, and keeps the lead", async () => {
    answerPerson({ name: "Orbit", domain: "orbit.example" });
    const lookups = answerCompany();
    const unpaid = await seedUnpaid({ previewEndsAt: previewTimes.searching() });
    const lead = await seedPersonLead("robin", unpaid);
    vi.spyOn(repositories.providerUsage, "reserveCost").mockImplementation(async ({ operation }) =>
      operation === OPERATION ? null : randomUUID(),
    );

    await expect(enrich(lead)).resolves.toBe("acknowledged");

    expect(lookups).toEqual([]);
    await expect(repositories.lead.findById(lead.id)).resolves.toMatchObject({
      person: { name: "Robin Orbit" },
      status: "new",
    });
  });

  it("stops at the monthly ceiling of the organization, and not at another one's", async () => {
    answerPerson({ name: "Orbit", domain: "orbit.example" });
    const lookups = answerCompany();
    const spent = {
      provider: "treg",
      operation: OPERATION,
      productId: product.id,
      units: 1,
    } as const;
    await prisma.providerUsage.createMany({
      data: [
        { ...spent, costMicros: monthlyMaxMicros - maxCostMicros + 1 },
        {
          ...spent,
          costMicros: monthlyMaxMicros,
          createdAt: new Date(Date.now() - time.THIRTY_DAYS - time.ONE_MINUTE),
        },
      ],
    });
    const lead = await seedPersonLead("robin");

    await enrich(lead);

    expect(lookups).toEqual([]);
    expect(sentJobs).toEqual([{ type: "lead.draft", leadId: lead.id }]);

    await enrich(await seedPersonLead("sam", await seedSubscriber("company-reader")));

    expect(lookups).toHaveLength(1);
  });

  it.each([
    { answer: "nothing", output: NO_COMPANY },
    { answer: "a company on another website", output: { ...ORBIT, domain: "nova.example" } },
    { answer: "a company on no website", output: { ...ORBIT, domain: null, website: null } },
    { answer: "an answer it cannot read", output: "Orbit" },
  ])("stores no fact after $answer, and does not ask again", async ({ output }) => {
    answerPerson({ name: "Orbit", domain: "orbit.example" });
    const lookups = answerCompany(output);
    const first = await seedPersonLead("robin");

    await enrich(first);
    await enrich(await seedPersonLead("sam"));

    expect(lookups).toHaveLength(1);
    await expect(prisma.company.findMany()).resolves.toMatchObject([
      { domain: "orbit.example", enrichedAt: expect.any(Date), industry: null, name: null },
    ]);
  });

  it.each([
    httpStatus.PAYMENT_REQUIRED,
    httpStatus.TOO_MANY_REQUESTS,
    httpStatus.SERVICE_UNAVAILABLE,
  ])("does not hold a lead back after a %i, and asks again for a later lead", async (status) => {
    answerPerson({ name: "Orbit", domain: "orbit.example" });
    answerFetch(
      COMPANY_URL,
      () => new Response(null, { status, headers: { "Retry-After": "90" } }),
    );
    const lead = await seedPersonLead("robin");

    await expect(enrich(lead)).resolves.toBe("acknowledged");

    expect(sentJobs).toEqual([{ type: "lead.draft", leadId: lead.id }]);

    const lookups = answerCompany();
    await enrich(await seedPersonLead("sam"));

    expect(lookups).toHaveLength(1);
    await expect(companyOf(lead)).resolves.toMatchObject(ORBIT_FACTS);
  });

  it("runs again when an answer could not be stored", async () => {
    answerPerson({ name: "Orbit", domain: "orbit.example" });
    answerCompany();
    vi.spyOn(repositories.company, "saveLookup").mockRejectedValueOnce(new Error("D1 is down"));
    const lead = await seedPersonLead("robin");

    await expect(enrich(lead)).resolves.toEqual({ retryAfterSeconds: expect.any(Number) });
    expect(sentJobs).toEqual([]);

    await expect(enrich(lead, 2)).resolves.toBe("acknowledged");
    await expect(companyOf(lead)).resolves.toMatchObject(ORBIT_FACTS);
  });

  it("counts nothing for a free answer, unless an earlier call may have been charged", async () => {
    const costs = async () => {
      const rows = await prisma.providerUsage.findMany({ where: { operation: OPERATION } });
      return rows.map(({ costMicros }) => costMicros);
    };
    const refuse = () => {
      answerFetch(COMPANY_URL, () => new Response(null, { status: httpStatus.PAYMENT_REQUIRED }));
    };
    answerPerson({ name: "Orbit", domain: "orbit.example" });
    refuse();

    await enrich(await seedPersonLead("robin"));
    await expect(costs()).resolves.toEqual([0]);

    routeFetch(COMPANY_URL, async () => {
      throw new TypeError("connection lost");
    });
    await enrich(await seedPersonLead("sam"));
    await expect(costs()).resolves.toEqual([maxCostMicros]);

    refuse();
    await enrich(await seedPersonLead("alex"));
    await expect(costs()).resolves.toEqual([maxCostMicros]);
  });

  it("forgets the old employer when the person has a new one without a website", async () => {
    answerPerson({ name: "Orbit Labs", domain: "orbit.example" });
    answerCompany();
    await enrich(await seedPersonLead("robin"));
    await prisma.person.updateMany({
      data: { enrichedAt: new Date(Date.now() - engineConstants.personRefreshMs) },
    });
    answerPerson({ name: "Nova Labs" });
    answerPages("Nova Labs", []);
    const lead = await seedPersonLead("robin", await seedSubscriber("company-reader"));

    await enrich(lead);

    await expect(companyOf(lead)).resolves.toBeUndefined();
  });

  it("names no employer when only a new website is known", async () => {
    answerPerson({ name: "Nova Labs", domain: "nova.example" });
    answerCompany();
    await enrich(await seedPersonLead("robin"));
    await prisma.person.updateMany({
      data: { enrichedAt: new Date(Date.now() - engineConstants.personRefreshMs) },
    });
    answerPerson({ domain: "orbit.example" });
    const lead = await seedPersonLead("robin", await seedSubscriber("company-reader"));

    await enrich(lead);

    await expect(repositories.lead.findById(lead.id)).resolves.toMatchObject({
      person: { company: null },
    });
    await expect(companyOf(lead)).resolves.toMatchObject(ORBIT_FACTS);
  });

  it("shows no facts of a website that belongs to somebody else", async () => {
    answerPerson({ name: "Robin's Bakery", domain: "orbit.example" });
    answerCompany();
    const lead = await seedPersonLead("robin");

    await enrich(lead);

    await expect(companyOf(lead)).resolves.toBeUndefined();
  });

  it("takes the new employer from a job change, not the one stored before", async () => {
    answerPerson({ name: "Nova", domain: "nova.example" });
    answerCompany();
    await enrich(await seedPersonLead("robin"));
    const lookups = answerCompany();
    const move = {
      authorProfileUrl: "https://linkedin.com/in/robin",
      companyDomain: "orbit.example",
      companyName: "Orbit",
    };
    const lead = await seedLead(move, await seedSubscriber("company-reader"), "job_change");

    await enrich(lead);

    await expect(lookups[0]?.json()).resolves.toEqual({ domain: "orbit.example" });
    await expect(companyOf(lead)).resolves.toMatchObject(ORBIT_FACTS);
  });
});
