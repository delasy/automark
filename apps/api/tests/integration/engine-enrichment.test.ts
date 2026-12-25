import { prisma, repositories } from "@huglead/db";
import { httpStatus, time } from "@huglead/shared/constants";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { consumeEngineBatch } from "../../src/engine/consumer.js";
import { personKey, profileHash, removePerson } from "../../src/engine/person.js";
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

const { mockReportError, mockReportMessage } = vi.hoisted(() => ({
  mockReportError: vi.fn(),
  mockReportMessage: vi.fn(),
}));

vi.mock("../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/error-reporting.js")>()),
  reportError: mockReportError,
  reportMessage: mockReportMessage,
}));

const ENRICH_URL = "https://api.context.dev/v1/people/enrich";
const SEARCH_URL = "https://api.context.dev/v1/people/search";
const LINKEDIN_URL = "https://linkedin.com/in/robin-orbit";
const X_URL = "https://x.com/robin_orbit";
const NINETY_DAYS = 3 * time.THIRTY_DAYS;

const ROBIN = {
  name: "Robin Orbit",
  role: "Operations Director",
  company: "Orbit",
  location: "Lisbon, Portugal",
  email: "robin@orbit.example",
};
const FOUND = {
  name: { full: "Robin\u200B Orbit" },
  email: ROBIN.email,
  location: { display: ROBIN.location, city: "Porto" },
  current_role: { title: ROBIN.role, organization: { name: ROBIN.company } },
  bio: "Invented bio",
};
const EMPLOYEE = {
  name: ROBIN.name,
  profiles: [X_URL, "https://www.linkedin.com/in/Robin-Orbit/"],
  location: { city: "Lisbon", region: null, country_code: "PT" },
  role: { title: ROBIN.role, company: { name: ROBIN.company, domain: "orbit.example" } },
  is_founder: null,
};
const SEARCHED = {
  name: ROBIN.name,
  role: ROBIN.role,
  company: ROBIN.company,
  location: "Lisbon, Portugal",
  email: null,
};

let product: Subscriber;

function candidate(score: number, person: unknown = FOUND) {
  return { status: "candidate", score, person };
}

function matchResponse(match: unknown, credits = 20): Response {
  return Response.json({ match }, { headers: { "X-Credits-Used": String(credits) } });
}

function answerLookup(match: unknown = candidate(80)): Request[] {
  return answerFetch(ENRICH_URL, () => matchResponse(match));
}

function answerSearch(results: unknown[]): Request[] {
  return answerFetch(SEARCH_URL, () =>
    Response.json(
      { results },
      { headers: { "X-Credits-Used": String(results.length === 0 ? 0 : 10) } },
    ),
  );
}

async function seedLead(signal: Partial<NewSignal>, owner = product) {
  const topSignal = await prisma.signal.create({
    data: { ...newSignal(randomUUID(), signal), source: "web" },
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

async function seedLeadOfAnotherProduct(signal: Partial<NewSignal>) {
  return seedLead(signal, await seedSubscriber("enrichment"));
}

async function enrichLead(leadId: string, attempt = 1, isRepeat?: boolean) {
  const id = randomUUID();
  const message = { type: "lead.enrich", leadId, isRepeat };
  await consumeEngineBatch(batchOf(delivery(id, message, attempt)));
  return outcomes.get(id);
}

async function storedLead(id: string) {
  return prisma.lead.findUniqueOrThrow({ where: { id }, include: { person: true } });
}

function draftOf({ id }: { id: string }) {
  return { type: "lead.draft", leadId: id };
}

beforeEach(async () => {
  mockReportError.mockClear();
  mockReportMessage.mockClear();
  env.CONTEXT_DEV_API_KEY = "context-test-key";
  installFetchRoutes();
  await resetEngine();
  product = await seedSubscriber("enrichment");
  await prisma.product.update({
    where: { id: product.id },
    data: { icp: "Operations leads in small teams" },
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

afterAll(async () => {
  await resetEngine();
  await prisma.$disconnect();
});

describe("looking up the person behind a lead on D1 (integration)", () => {
  it.each([
    {
      profile: "LinkedIn",
      signal: { authorProfileUrl: LINKEDIN_URL, companyDomain: "www.orbit.example" },
      body: { social_urls: [LINKEDIN_URL], company: { domain: "orbit.example" } },
    },
    {
      profile: "X",
      signal: { authorProfileUrl: X_URL, authorName: "Robin" },
      body: { social_urls: [X_URL] },
    },
  ])("stores a match of 80 for a lead with a $profile profile", async ({ body, signal }) => {
    const requests = answerLookup();
    const lead = await seedLead(signal);

    await expect(enrichLead(lead.id)).resolves.toBe("acknowledged");

    expect(requests).toHaveLength(1);
    await expect(requests[0]?.json()).resolves.toEqual(body);
    await expect(storedLead(lead.id)).resolves.toMatchObject({
      personKey: signal.authorProfileUrl,
      status: "new",
      person: {
        ...ROBIN,
        profileUrl: signal.authorProfileUrl,
        enrichedAt: expect.any(Date),
      },
    });
    await expect(prisma.providerUsage.findMany()).resolves.toMatchObject([
      {
        provider: "context_dev",
        operation: "people.enrich",
        productId: product.id,
        units: 20,
        costMicros: 40_000,
      },
    ]);
    expect(sentJobs).toEqual([draftOf(lead)]);
  });

  it("asks about a person again only after 90 days, and keeps what the new answer leaves out", async () => {
    await repositories.person.upsert(LINKEDIN_URL, {
      ...ROBIN,
      enrichedAt: new Date(Date.now() - NINETY_DAYS + time.ONE_MINUTE),
    });
    const requests = answerLookup(
      candidate(100, {
        name: { full: "x".repeat(301) },
        email: "robin at orbit",
        location: { city: "Porto", region: null, country: "Portugal" },
      }),
    );
    const first = await seedLead({ authorProfileUrl: LINKEDIN_URL });
    const second = await seedLeadOfAnotherProduct({ authorProfileUrl: LINKEDIN_URL });

    await enrichLead(first.id);

    expect(requests).toEqual([]);
    await expect(storedLead(first.id)).resolves.toMatchObject({ person: ROBIN });

    await prisma.person.updateMany({ data: { enrichedAt: new Date(Date.now() - NINETY_DAYS) } });
    await enrichLead(second.id);

    expect(requests).toHaveLength(1);
    await expect(storedLead(second.id)).resolves.toMatchObject({
      person: { ...ROBIN, name: "x".repeat(300), location: "Porto, Portugal" },
    });
    expect(sentJobs).toEqual([draftOf(first), draftOf(second)]);
  });

  it.each([
    [{ city: "Porto", region: null, country: "PT" }, "Porto, Portugal"],
    [{ city: "Porto", region: "Norte", country: "Portugal" }, "Porto, Norte, Portugal"],
    [{ display: "Porto, PT", city: "Porto", country: "PT" }, "Porto, PT"],
  ])("stores the place %j as %j", async (location, expected) => {
    answerLookup(candidate(100, { ...FOUND, location }));
    const lead = await seedLead({ authorProfileUrl: LINKEDIN_URL });

    await enrichLead(lead.id);

    await expect(storedLead(lead.id)).resolves.toMatchObject({ person: { location: expected } });
  });

  it("pays once for two leads of one person at the same moment", async () => {
    const send = vi.spyOn(workerEnv.JOBS, "send");
    const first = await seedLead({ authorProfileUrl: LINKEDIN_URL });
    const second = await seedLeadOfAnotherProduct({ authorProfileUrl: LINKEDIN_URL });
    let lookups = 0;
    routeFetch(ENRICH_URL, async () => {
      lookups += 1;
      await enrichLead(second.id);
      return matchResponse(candidate(80));
    });

    await enrichLead(first.id);

    const waiting = { type: "lead.enrich", leadId: second.id };
    expect(send).toHaveBeenCalledWith(waiting, { delaySeconds: 60 });
    expect(sentJobs).toEqual([waiting, draftOf(first)]);

    await enrichLead(second.id);

    expect(lookups).toBe(1);
    expect(sentJobs).toEqual([waiting, draftOf(first), draftOf(second)]);
    await expect(storedLead(second.id)).resolves.toMatchObject({ person: ROBIN });
  });

  it("uses the answer another lead got just before this one could ask", async () => {
    const requests = answerLookup();
    const lead = await seedLead({ authorProfileUrl: LINKEDIN_URL });
    await repositories.person.upsert(LINKEDIN_URL, { ...ROBIN, enrichedAt: new Date() });
    vi.spyOn(repositories.person, "findByProfileUrl").mockResolvedValueOnce(null);

    await enrichLead(lead.id);

    expect(requests).toEqual([]);
    await expect(storedLead(lead.id)).resolves.toMatchObject({ person: ROBIN });
  });

  it.each([
    {
      answer: "a match of 79",
      match: candidate(79),
      signal: { authorName: "robin.o", companyName: "Orbit Labs" },
      known: { name: "robin.o", company: "Orbit Labs" },
    },
    {
      answer: "nobody",
      match: { status: "not_found", score: null, person: null },
      signal: {},
      known: { name: null, company: null },
    },
  ])("stores nothing the vendor said after $answer, for 90 days", async (miss) => {
    const requests = answerLookup(miss.match);
    const signal = { ...miss.signal, authorProfileUrl: LINKEDIN_URL };
    const first = await seedLead(signal);
    const second = await seedLeadOfAnotherProduct(signal);

    await enrichLead(first.id);
    await enrichLead(second.id);

    expect(requests).toHaveLength(1);
    const people = await prisma.person.findMany();
    expect(people).toMatchObject([
      { ...miss.known, role: null, location: null, email: null, enrichedAt: expect.any(Date) },
    ]);
    await expect(storedLead(second.id)).resolves.toMatchObject({ personId: people[0]?.id });
    expect(sentJobs).toEqual([draftOf(first), draftOf(second)]);
  });

  it("keeps what another lead stored about the person while the vendor answers", async () => {
    const lead = await seedLead({
      authorProfileUrl: LINKEDIN_URL,
      authorName: "robin.o",
      companyName: "Orbit Labs",
    });
    routeFetch(ENRICH_URL, async () => {
      await repositories.person.createIfMissing(LINKEDIN_URL, { ...SEARCHED, enrichedAt: null });
      return matchResponse({ status: "not_found", score: null, person: null });
    });

    await enrichLead(lead.id);

    await expect(storedLead(lead.id)).resolves.toMatchObject({
      person: { ...SEARCHED, enrichedAt: expect.any(Date) },
    });
  });

  it.each([
    { author: "a Reddit user", signal: { authorProfileUrl: "https://reddit.com/user/robin" } },
    { author: "a page elsewhere", signal: { authorProfileUrl: "https://robin.example/me" } },
    { author: "a handle", signal: { authorHandle: "robin" } },
    { author: "a company page without a domain", signal: {}, page: true },
    { author: "nothing", signal: { companyDomain: null } },
  ])("looks nobody up for a lead with $author", async ({ page, signal }) => {
    const requests = [answerLookup(), answerSearch([EMPLOYEE])];
    const lead = await seedLead({
      companyDomain: page ? null : "orbit.example",
      authorProfileUrl: page ? "https://linkedin.com/company/orbit" : null,
      ...signal,
    });

    await enrichLead(lead.id);

    expect(requests).toEqual([[], []]);
    await expect(prisma.person.count()).resolves.toBe(0);
    expect(sentJobs).toEqual([draftOf(lead)]);
  });

  it("does nothing for a lead that is gone or no longer new", async () => {
    const requests = answerLookup();
    const lead = await seedLead({ authorProfileUrl: LINKEDIN_URL });
    await prisma.lead.update({ where: { id: lead.id }, data: { status: "ready" } });

    await expect(enrichLead(lead.id)).resolves.toBe("acknowledged");
    await expect(enrichLead("gone")).resolves.toBe("acknowledged");

    expect(requests).toEqual([]);
    expect(sentJobs).toEqual([]);
    await expect(prisma.person.count()).resolves.toBe(0);
  });
});

describe("finding a person at a lead's company on D1 (integration)", () => {
  const PAGE_URL = "https://linkedin.com/company/orbit";
  const other = (slug: string, title: string) => ({
    ...EMPLOYEE,
    name: slug,
    profiles: [`https://linkedin.com/in/${slug}`],
    role: { title, company: null },
  });

  it.each([
    { named: "domain", signal: {}, key: "company:orbit.example" },
    { named: "LinkedIn page", signal: { authorProfileUrl: PAGE_URL }, key: PAGE_URL },
  ])("takes the best-fitting person of a company known by its $named", async ({ key, signal }) => {
    const searches = answerSearch([
      { ...EMPLOYEE, profiles: ["https://robin.example", "not a link"] },
      other("opted-out", "Operations leads"),
      { ...other("founder", "Founder"), is_founder: true, location: null },
      EMPLOYEE,
    ]);
    const lookups = answerLookup({ status: "not_found", score: null, person: null });
    await repositories.removedPerson.add(profileHash("https://linkedin.com/in/opted-out"));
    const lead = await seedLead({ companyDomain: "orbit.example", ...signal });

    await enrichLead(lead.id);

    expect(searches).toHaveLength(1);
    await expect(searches[0]?.json()).resolves.toEqual({
      type: "explicit",
      company_domains: ["orbit.example"],
      seniorities: ["executive", "director"],
    });
    expect(lookups).toHaveLength(1);
    await expect(lookups[0]?.json()).resolves.toEqual({
      social_urls: [LINKEDIN_URL],
      company: { domain: "orbit.example" },
    });
    await expect(storedLead(lead.id)).resolves.toMatchObject({
      personKey: key,
      person: { ...SEARCHED, profileUrl: LINKEDIN_URL, enrichedAt: expect.any(Date) },
    });
    await expect(
      prisma.providerUsage.findFirst({ where: { operation: "people.search" } }),
    ).resolves.toMatchObject({ units: 10, costMicros: 20_000, productId: product.id });
    expect(sentJobs).toEqual([draftOf(lead)]);
  });

  it("pays for no second search when a lead comes round again without a message", async () => {
    const searches = answerSearch([EMPLOYEE]);
    const lead = await seedLead({ companyDomain: "orbit.example" });

    await enrichLead(lead.id, 1, true);

    expect(searches).toEqual([]);
    expect(sentJobs).toEqual([draftOf(lead)]);
  });

  it.each([
    [{ city: "Toronto", region: "Ontario", country_code: "CA" }, "Toronto, Ontario, Canada"],
    [{ city: "Munich", region: "Bavaria", country_code: " de " }, "Munich, Bavaria, Germany"],
    [{ city: "Tbilisi", region: null, country_code: "GE" }, "Tbilisi, Georgia"],
    [{ city: "Springfield", region: null, country_code: "XX" }, "Springfield, XX"],
    [{ city: "San Francisco", region: "CA", country_code: null }, "San Francisco, CA"],
    [{ city: null, region: null, country_code: null }, null],
  ])("writes the country of %j by its name", async (location, expected) => {
    answerSearch([{ ...EMPLOYEE, location }]);
    answerLookup({ status: "not_found", score: null, person: null });
    const lead = await seedLead({ companyDomain: "orbit.example" });

    await enrichLead(lead.id);

    await expect(storedLead(lead.id)).resolves.toMatchObject({ person: { location: expected } });
  });

  it("keeps a person it already knows as they are", async () => {
    answerSearch([{ ...EMPLOYEE, name: "Someone Else", profiles: [X_URL] }]);
    const lookups = answerLookup();
    await repositories.person.upsert(X_URL, { ...ROBIN, enrichedAt: new Date() });
    const lead = await seedLead({ companyDomain: "orbit.example" });

    await enrichLead(lead.id);

    expect(lookups).toEqual([]);
    await expect(storedLead(lead.id)).resolves.toMatchObject({
      person: { ...ROBIN, profileUrl: X_URL },
    });
  });

  it("moves on without a person when it finds none", async () => {
    answerSearch([]);
    const lookups = answerLookup();
    const lead = await seedLead({ companyDomain: "orbit.example" });

    await enrichLead(lead.id);

    expect(lookups).toEqual([]);
    await expect(storedLead(lead.id)).resolves.toMatchObject({ person: null });
    expect(sentJobs).toEqual([draftOf(lead)]);
  });

  it("stores and looks up nobody for a product deleted meanwhile", async () => {
    const lookups = answerLookup();
    const lead = await seedLead({ companyDomain: "orbit.example" });
    routeFetch(SEARCH_URL, async () => {
      await prisma.product.delete({ where: { id: product.id } });
      return Response.json({ results: [EMPLOYEE] });
    });

    await expect(enrichLead(lead.id)).resolves.toBe("acknowledged");

    expect(lookups).toEqual([]);
    await expect(prisma.person.count()).resolves.toBe(0);
  });
});

describe("enriching a lead when something fails on D1 (integration)", () => {
  it("tries again once after an outage, then moves on with the person the search found", async () => {
    const searches = answerSearch([EMPLOYEE]);
    const lookups = answerFetch(
      ENRICH_URL,
      () =>
        new Response(null, {
          status: httpStatus.SERVICE_UNAVAILABLE,
          headers: { "Retry-After": "90" },
        }),
    );
    const lead = await seedLead({ companyDomain: "orbit.example" });

    await expect(enrichLead(lead.id)).resolves.toEqual({ retryAfterSeconds: 90 });

    expect(sentJobs).toEqual([]);

    await expect(enrichLead(lead.id, 2)).resolves.toBe("acknowledged");

    expect(sentJobs).toEqual([draftOf(lead)]);
    expect(searches).toHaveLength(1);
    expect(lookups).toHaveLength(2);
    expect(mockReportError).toHaveBeenCalledTimes(2);
    expect(mockReportError).toHaveBeenLastCalledWith(
      expect.objectContaining({ name: "VendorError", status: httpStatus.SERVICE_UNAVAILABLE }),
      { extra: { leadId: lead.id, phase: "lead_enrich" } },
    );
    await expect(storedLead(lead.id)).resolves.toMatchObject({
      person: { ...SEARCHED, enrichedAt: null },
    });

    answerLookup();
    const later = await seedLeadOfAnotherProduct({ authorProfileUrl: LINKEDIN_URL });
    await enrichLead(later.id);

    await expect(storedLead(later.id)).resolves.toMatchObject({ person: ROBIN });
  });

  it.each([
    {
      failure: "a 402",
      answer: () => new Response(null, { status: httpStatus.PAYMENT_REQUIRED }),
    },
    { failure: "an unusable answer", answer: () => Response.json({ match: "Robin Orbit" }) },
  ])("reports $failure and moves on at once", async ({ answer }) => {
    answerFetch(ENRICH_URL, answer);
    const lead = await seedLead({ authorProfileUrl: LINKEDIN_URL });

    await expect(enrichLead(lead.id)).resolves.toBe("acknowledged");

    expect(mockReportError).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ name: "VendorError", retryable: false }),
      expect.anything(),
    );
    await expect(prisma.person.count()).resolves.toBe(0);
    expect(sentJobs).toEqual([draftOf(lead)]);
  });

  it.each([
    {
      stored: "found today and never looked up",
      enrichedDaysAgo: null,
      foundDaysAgo: 0,
      used: true,
    },
    { stored: "looked up 90 days ago", enrichedDaysAgo: 90, foundDaysAgo: 200, used: false },
    {
      stored: "found 90 days ago and never looked up",
      enrichedDaysAgo: null,
      foundDaysAgo: 90,
      used: false,
    },
  ])(
    "after a failed lookup, uses a person $stored: $used",
    async ({ enrichedDaysAgo, foundDaysAgo, used }) => {
      const daysAgo = (days: number) => new Date(Date.now() - days * time.ONE_DAY);
      await prisma.person.create({
        data: {
          ...SEARCHED,
          profileUrl: LINKEDIN_URL,
          enrichedAt: enrichedDaysAgo === null ? null : daysAgo(enrichedDaysAgo),
          createdAt: daysAgo(foundDaysAgo),
        },
      });
      answerFetch(ENRICH_URL, () => new Response(null, { status: httpStatus.PAYMENT_REQUIRED }));
      answerSearch([EMPLOYEE]);
      const byProfile = await seedLead({ authorProfileUrl: LINKEDIN_URL });
      const byCompany = await seedLead({ companyDomain: "orbit.example" });

      for (const { id } of [byProfile, byCompany]) {
        await expect(enrichLead(id)).resolves.toBe("acknowledged");

        const { person } = await storedLead(id);
        expect(person?.name).toBe(used ? SEARCHED.name : undefined);
      }

      expect(sentJobs).toEqual([draftOf(byProfile), draftOf(byCompany)]);
    },
  );

  it("moves on without a key and warns once a day", async () => {
    env.CONTEXT_DEV_API_KEY = undefined;
    const requests = [answerLookup(), answerSearch([EMPLOYEE])];
    const byProfile = await seedLead({ authorProfileUrl: LINKEDIN_URL });
    const byCompany = await seedLead({ companyDomain: "orbit.example" });

    await enrichLead(byProfile.id);
    await enrichLead(byCompany.id);

    expect(requests).toEqual([[], []]);
    expect(sentJobs).toEqual([draftOf(byProfile), draftOf(byCompany)]);
    expect(mockReportError).not.toHaveBeenCalled();
    expect(mockReportMessage).toHaveBeenCalledExactlyOnceWith(expect.any(String), "warning", {
      extra: { missing: ["CONTEXT_DEV_API_KEY"] },
    });
    await expect(prisma.person.count()).resolves.toBe(0);
  });

  it("retries after a database error, and the retry can look the person up", async () => {
    answerLookup();
    const lead = await seedLead({ authorProfileUrl: LINKEDIN_URL });
    vi.spyOn(repositories.person, "upsert").mockRejectedValueOnce(
      new Error("database unavailable"),
    );

    await expect(enrichLead(lead.id)).resolves.toEqual({ retryAfterSeconds: 30 });
    expect(sentJobs).toEqual([]);

    await expect(enrichLead(lead.id, 2)).resolves.toBe("acknowledged");

    await expect(storedLead(lead.id)).resolves.toMatchObject({ person: ROBIN });
    expect(sentJobs).toEqual([draftOf(lead)]);
  });
});

describe("enriching the lead of a removed person on D1 (integration)", () => {
  async function expectNothingLeft(): Promise<void> {
    await expect(
      prisma.lead.count({ where: { organizationId: product.organizationId } }),
    ).resolves.toBe(0);
    await expect(prisma.person.count()).resolves.toBe(0);
    expect(sentJobs).toEqual([]);
  }

  it.each([
    { known: "the profile in its key", signal: { authorProfileUrl: LINKEDIN_URL } },
    { known: "a linked person", signal: { companyDomain: "orbit.example" }, linked: true },
  ])("looks up nobody and deletes the lead, known by $known", async ({ linked, signal }) => {
    const requests = [answerLookup(), answerSearch([EMPLOYEE])];
    const lead = await seedLead(signal);

    if (linked) {
      const { id } = await repositories.person.upsert(LINKEDIN_URL, { ...ROBIN, enrichedAt: null });
      await prisma.lead.update({ where: { id: lead.id }, data: { personId: id } });
    }

    await repositories.removedPerson.add(profileHash(LINKEDIN_URL));

    await enrichLead(lead.id);

    expect(requests).toEqual([[], []]);
    await expectNothingLeft();
  });

  it.each([
    { result: "a match", answer: () => matchResponse(candidate(80)) },
    {
      result: "a refusal",
      answer: () => new Response(null, { status: httpStatus.PAYMENT_REQUIRED }),
    },
  ])("leaves nothing of a person removed while the vendor answers $result", async ({ answer }) => {
    const lead = await seedLead({ authorProfileUrl: LINKEDIN_URL });
    routeFetch(ENRICH_URL, async () => {
      await removePerson(LINKEDIN_URL);
      return answer();
    });

    await expect(enrichLead(lead.id)).resolves.toBe("acknowledged");

    await expectNothingLeft();
  });

  it("leaves nothing of a person whose other link, named by the vendor, was removed", async () => {
    const memberUrl = "https://linkedin.com/in/ACoAAExampleRobin";
    const socialUrls = ["not a link", "https://www.linkedin.com/in/Robin-Orbit/"];
    answerLookup(candidate(80, { ...FOUND, social_urls: socialUrls }));
    await repositories.removedPerson.add(profileHash(LINKEDIN_URL));
    const lead = await seedLead({ authorProfileUrl: memberUrl });

    await expect(enrichLead(lead.id)).resolves.toBe("acknowledged");

    await expectNothingLeft();
    const hash = profileHash(memberUrl);
    await expect(repositories.removedPerson.findExisting([hash])).resolves.toEqual(new Set([hash]));
  });

  it("leaves nothing of a person removed while linking them fails", async () => {
    answerLookup();
    const lead = await seedLead({ authorProfileUrl: LINKEDIN_URL });
    vi.spyOn(repositories.lead, "updateIfStatus").mockImplementationOnce(async () => {
      await repositories.removedPerson.add(profileHash(LINKEDIN_URL));
      throw new Error("database unavailable");
    });

    await expect(enrichLead(lead.id)).resolves.toEqual({ retryAfterSeconds: 30 });

    await expectNothingLeft();
  });
});
