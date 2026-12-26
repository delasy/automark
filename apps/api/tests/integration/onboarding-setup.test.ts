import { type Prisma, prisma, repositories } from "@huglead/db";
import { errors, httpStatus, productLimits, time } from "@huglead/shared/constants";
import {
  type CompanySearchDto,
  CompanySearchResponseSchema,
  type CompanyXAccountDto,
  CompanyXAccountResponseSchema,
  ErrorResponseSchema,
  type KeywordSuggestionsDto,
  KeywordSuggestionsResponseSchema,
} from "@huglead/shared/dtos";
import { createHash, randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import { countForToday } from "../../src/engine/preview/daily-counts.js";
import * as claims from "../../src/lib/claims.js";
import {
  durableObjectCalls,
  respondWith,
  settleBackgroundWork,
} from "../helpers/cloudflare-workers.js";
import { captureConsoleLines, loggedLines } from "../helpers/console-lines.js";
import { serveDurableObjects } from "../helpers/durable-objects.js";
import { answerModel, BRAND_URL, modelInput } from "../helpers/engine-profile.js";
import { resetEngine } from "../helpers/engine-source.js";
import { answerFetch, installFetchRoutes, routeFetch } from "../helpers/fetch-routes.js";
import { completion } from "../helpers/openrouter.js";
import {
  endPlan,
  type OrganizationRoster,
  removeSeededOrganizations,
  seedPaidOrganization,
  seedUser,
} from "../helpers/organization-roster.js";
import { costRows } from "../helpers/preview.js";
import { sessionFor, type SessionTestUser } from "../helpers/session-client.js";

const { mockGetSession, mockReportError, mockReportMessage } = vi.hoisted(() => {
  process.env.CONTEXT_DEV_API_KEY = "context-dev-test-key";
  process.env.OPENROUTER_API_KEY = "openrouter-test-key";
  process.env.TREG_TOKEN = "treg-test-key";

  return {
    mockGetSession: vi.fn<() => Promise<unknown>>(),
    mockReportError: vi.fn(),
    mockReportMessage: vi.fn(),
  };
});

vi.mock("../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/error-reporting.js")>()),
  reportError: mockReportError,
  reportMessage: mockReportMessage,
}));
vi.mock("../../src/lib/auth.js", () => ({
  auth: {
    api: { getSession: async () => ({ headers: new Headers(), response: await mockGetSession() }) },
    handler: vi.fn(),
  },
}));

const { app } = await import("../../src/app.js");
const { env } = await import("../../src/env.js");
const { previewConstants } = await import("../../src/engine/preview/constants.js");

const SEARCH_OPERATION = "harvestapi.linkedin.company.search";
const IDEAS_OPERATION = "profile.keyword_ideas";
const SEARCH_MICROS = 4000;
const SETUP_CAP_MICROS = 300_000;
const LIMIT_REACHED = { reason: "limit_reached", status: "refused" };
const NOT_ALLOWED = { reason: "not_allowed", status: "refused" };
const NOT_READY = { reason: "not_ready", status: "refused" };
const UNAVAILABLE = { reason: "unavailable", status: "refused" };
const RAW_VENDOR_TEXT = "upstream says: token abc";

const acme = {
  universalName: "acme-studio",
  name: "Acme Studio",
  linkedinUrl: "https://www.linkedin.com/company/Acme-Studio/",
  industries: "Design Services",
  location: { linkedinText: "Berlin, Germany" },
  followers: "2K followers",
  summary: "We draw logos.",
  logo: "https://media.example/logo.png",
};
const acmeMatch = {
  name: "Acme Studio",
  linkedinUrl: "https://linkedin.com/company/acme-studio",
  description: "Design Services · Berlin, Germany",
};

type ProductColumns = Partial<Prisma.ProductUncheckedCreateInput>;

interface Asker extends Pick<OrganizationRoster, "organizationId"> {
  ipAddress?: string;
  user: SessionTestUser | null;
}

let addressCount = 0;
let ipAddress: string;
let organization: OrganizationRoster;
let productId: string;
let owner: Asker;

async function request(
  { organizationId, user, ...asker }: Asker,
  method: string,
  path: string,
  body?: object,
): Promise<Response> {
  mockGetSession.mockResolvedValue(user === null ? null : sessionFor(user));

  return app.request(`/api/organizations/${organizationId}/${path}`, {
    method,
    headers: {
      "cf-connecting-ip": asker.ipAddress ?? ipAddress,
      "content-type": "application/json",
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function sendSearch(asker: Asker, query = "acme"): Promise<Response> {
  return request(asker, "GET", `companies?${new URLSearchParams({ query }).toString()}`);
}

async function sendSuggest(asker: Asker): Promise<Response> {
  return request(asker, "POST", "product/keyword-suggestions");
}

async function search(query = "acme", asker = owner): Promise<CompanySearchDto> {
  const res = await sendSearch(asker, query);
  expect(res.status).toBe(httpStatus.OK);
  return CompanySearchResponseSchema.parse(await res.json()).data;
}

async function sendFindXAccount(company: Record<string, string>, asker: Asker): Promise<Response> {
  return request(asker, "GET", `companies/x-account?${new URLSearchParams(company).toString()}`);
}

async function findXAccount(
  company: Record<string, string>,
  asker = owner,
): Promise<CompanyXAccountDto> {
  const res = await sendFindXAccount(company, asker);
  expect(res.status).toBe(httpStatus.OK);
  return CompanyXAccountResponseSchema.parse(await res.json()).data;
}

async function suggest(asker = owner): Promise<KeywordSuggestionsDto> {
  const res = await sendSuggest(asker);
  expect(res.status).toBe(httpStatus.OK);
  return KeywordSuggestionsResponseSchema.parse(await res.json()).data;
}

function searchUrl(query: string): string {
  const url = new URL(`https://treg.to/call/${SEARCH_OPERATION}`);
  url.search = new URLSearchParams({ search: query, page: "1" }).toString();
  return url.href;
}

function foundCompanies(answer: unknown = { elements: [acme] }): Response {
  return Response.json(answer, { headers: { "X-Treg-Cost-Micro": String(SEARCH_MICROS) } });
}

function answerSearch(query: string, answer?: unknown): Request[] {
  return answerFetch(searchUrl(query), () =>
    answer instanceof Response ? answer.clone() : foundCompanies(answer),
  );
}

function answerBrand(brand: object | null, partial = false): Request[] {
  return answerFetch(BRAND_URL, () =>
    Response.json({ brand, partial }, { headers: { "X-Credits-Used": "10" } }),
  );
}

function namesOf(count: number): string[] {
  return Array.from({ length: count }, (_, index) => `rival ${String(index)}`);
}

function vendorDown(): Response {
  return new Response(RAW_VENDOR_TEXT, { status: httpStatus.BAD_GATEWAY });
}

function cheapIdeas(...suggestions: string[]): Response {
  return completion({ suggestions }, { cost: 0.001, total_tokens: 900 });
}

function answerIdeas(...suggestions: string[]): Request[] {
  return answerModel({}, {}, { ideas: cheapIdeas(...suggestions) });
}

async function seedProductOf(
  { organizationId }: Pick<OrganizationRoster, "organizationId">,
  columns: ProductColumns = {},
): Promise<string> {
  const { id } = await prisma.product.create({
    data: {
      organizationId,
      url: "https://acme.example",
      name: "Acme",
      description: "Reminds late payers",
      offer: "Chases invoices",
      icp: "Small studios",
      competitors: [],
      painPoints: ["clients pay late"],
      exclusions: [],
      keywords: ["late invoices"],
      keywordSuggestions: ["unpaid work"],
      onboardingStep: "goals",
      status: "ready",
      ...columns,
    },
  });

  return id;
}

async function changeProduct(data: Prisma.ProductUncheckedUpdateInput): Promise<void> {
  await prisma.product.update({ where: { id: productId }, data });
}

async function stored() {
  return repositories.product.findById(productId);
}

async function endSubscription({ organizationId }: OrganizationRoster): Promise<void> {
  await prisma.organizationSubscription.deleteMany({ where: { organizationId } });
}

async function seedAnotherOwner(): Promise<Asker> {
  const other = await seedPaidOrganization();
  await endSubscription(other);
  await seedProductOf(other);
  return { organizationId: other.organizationId, user: other.owner };
}

async function subscribe(): Promise<void> {
  const { organizationId } = organization;
  await prisma.organizationSubscription.create({
    data: {
      organizationId,
      plan: "organization",
      status: "active",
      paddleSubscriptionId: `sub_setup_${randomUUID()}`,
    },
  });
}

async function spend(operation: string, costMicros: number): Promise<void> {
  await repositories.providerUsage.create({
    provider: "treg",
    operation,
    units: 1,
    costMicros,
    productId,
  });
}

async function spentInSetup(): Promise<number> {
  const rows = await costRows(productId);
  return rows.reduce((sum, { costMicros }) => sum + costMicros, 0);
}

function reportedErrors(): string {
  return mockReportError.mock.calls
    .map(([err, options]) => `${String(err)} ${JSON.stringify(options)}`)
    .join("\n");
}

function countCalls(): number {
  return durableObjectCalls.filter(({ namespace }) => namespace === "RATE_LIMITER").length;
}

beforeEach(async () => {
  addressCount += 1;
  ipAddress = `203.0.113.${String(addressCount)}`;
  mockReportError.mockReset();
  mockReportMessage.mockReset();
  installFetchRoutes();
  await resetEngine();
  organization = await seedPaidOrganization();
  await endSubscription(organization);
  productId = await seedProductOf(organization);
  owner = { organizationId: organization.organizationId, user: organization.owner };
  durableObjectCalls.length = 0;
});

afterEach(async () => {
  await settleBackgroundWork();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await removeSeededOrganizations();
});

afterAll(async () => {
  await resetEngine();
  await prisma.$disconnect();
});

describe("GET /api/organizations/{organizationId}/companies (integration)", () => {
  it("finds companies once, and answers everyone after that from the cache", async () => {
    const vendor = answerSearch("acme studio");
    const found = { companies: [acmeMatch], status: "found" };

    await expect(search("Acme Studio")).resolves.toEqual(found);

    expect(vendor).toHaveLength(1);
    expect(vendor[0]?.headers.get("x-treg-route-max-cost")).toBe("0.004");
    expect(vendor[0]?.headers.get("idempotency-key")).not.toMatch(/acme/i);
    await expect(costRows(productId)).resolves.toEqual([
      { costMicros: SEARCH_MICROS, operation: `setup:${SEARCH_OPERATION}`, units: 1 },
    ]);

    const counted = countCalls();
    await expect(search("  ACME \t studio ")).resolves.toEqual(found);
    await expect(search("acme studio", await seedAnotherOwner())).resolves.toEqual(found);
    expect(vendor).toHaveLength(1);
    expect(countCalls()).toBe(counted);
    await expect(spentInSetup()).resolves.toBe(SEARCH_MICROS);
  });

  it("keeps nothing about who searched in the cache", async () => {
    answerSearch("acme");
    const claim = vi.spyOn(claims, "claimOnce");

    await search();

    expect(claim).toHaveBeenCalledExactlyOnceWith(
      `onboarding:company-search:${createHash("sha256").update("acme").digest("hex")}`,
      time.ONE_WEEK,
      JSON.stringify([acmeMatch]),
    );
  });

  it("lists only clean companies that can be saved as competitors, each once", async () => {
    const entries = [
      { ...acme, name: "Acme\u202E\n Studio https://evil.example", industries: ["Design", "Art"] },
      { ...acme, name: "Acme again" },
      { universalName: "Bare_One", name: "Bare" },
      { universalName: "school", name: "School", linkedinUrl: "https://linkedin.com/school/x" },
      { universalName: "person", name: "Person", linkedinUrl: "https://linkedin.com/in/x" },
      { universalName: "evil", name: "Evil", linkedinUrl: "https://linkedin.com.evil.example/c" },
      { universalName: "../in/robin", name: "Escaped" },
      { universalName: "unnamed" },
      { universalName: "blank", name: "\u200B" },
      { name: "No universal name" },
      "not a company",
      ...namesOf(9).map((name) => ({
        universalName: name.replace(" ", "-"),
        name: name.repeat(40),
        industries: 7,
        location: "Berlin",
      })),
    ];
    answerSearch("acme", { elements: entries });

    const outcome = await search();

    const companies = outcome.status === "found" ? outcome.companies : [];
    expect(companies).toEqual([
      { ...acmeMatch, description: "Design, Art · Berlin, Germany" },
      { name: "Bare", linkedinUrl: "https://linkedin.com/company/bare_one", description: null },
      ...namesOf(6).map((name) => ({
        name: name.repeat(40).slice(0, productLimits.name.MAX_LENGTH).trimEnd(),
        linkedinUrl: `https://linkedin.com/company/${name.replace(" ", "-")}`,
        description: null,
      })),
    ]);

    const competitors = companies
      .slice(0, productLimits.competitors.MAX_ITEMS)
      .map(({ linkedinUrl, name }) => ({ domain: null, linkedinUrl, name, xHandle: null }));
    const saved = await request(owner, "PATCH", "product", { competitors });
    expect(saved.status).toBe(httpStatus.OK);
    await expect(stored()).resolves.toMatchObject({ competitors });
  });

  it.each(["", "ac", " a c ", "a-!?-c", "a".repeat(81)])(
    "refuses the name %j without counting or asking anything",
    async (query) => {
      const res = await sendSearch(owner, query);

      expect(res.status).toBe(httpStatus.BAD_REQUEST);
      expect(durableObjectCalls).toEqual([]);
      await expect(costRows(productId)).resolves.toEqual([]);
    },
  );

  it.each<[string, unknown, number]>([
    ["a company for a week", { elements: [acme] }, time.ONE_WEEK],
    ["an empty list for a day", { elements: [] }, time.ONE_DAY],
    [
      "a list without a usable company for a day",
      { elements: [{ universalName: "x" }] },
      time.ONE_DAY,
    ],
    [
      "a name nobody has for a day",
      Response.json({}, { headers: { "X-Treg-Result-State": "empty", "X-Treg-Cost-Micro": "0" } }),
      time.ONE_DAY,
    ],
  ])("remembers %s", async (_case, answer, lifetimeMs) => {
    const vendor = answerSearch("acme", answer);
    const start = Date.now();
    vi.useFakeTimers({ now: start, toFake: ["Date"] });
    const outcome = await search();
    expect(outcome.status).toBe("found");

    vi.setSystemTime(start + lifetimeMs - time.ONE_MINUTE);
    await expect(search()).resolves.toEqual(outcome);
    expect(vendor).toHaveLength(1);

    vi.setSystemTime(start + lifetimeMs + time.ONE_MINUTE);
    await expect(search()).resolves.toEqual(outcome);
    expect(vendor).toHaveLength(2);
  });

  it.each(["not JSON", '{"companies":[]}', '[{"name":"Acme"}]'])(
    "searches again over the unusable cache value %s, and replaces it",
    async (value) => {
      const vendor = answerSearch("acme");
      const key = createHash("sha256").update("acme").digest("hex");
      await claims.claimOnce(`onboarding:company-search:${key}`, time.ONE_WEEK, value);

      await expect(search()).resolves.toMatchObject({ companies: [acmeMatch] });
      await expect(search()).resolves.toMatchObject({ companies: [acmeMatch] });

      expect(vendor).toHaveLength(1);
      expect(mockReportError).not.toHaveBeenCalled();
    },
  );

  it("still answers, and still counts, while the cache is down", async () => {
    const vendor = answerSearch("acme");
    respondWith("CLAIMS", "*", async () => {
      throw new Error("claims unavailable");
    });
    const outcomes: CompanySearchDto[] = [];

    for (let count = 0; count < 42; count += 1) {
      outcomes.push(await search());
    }

    expect(outcomes.slice(0, 40)).toEqual(
      outcomes.slice(0, 40).map(() => ({ companies: [acmeMatch], status: "found" })),
    );
    expect(outcomes.slice(40)).toEqual([LIMIT_REACHED, LIMIT_REACHED]);
    expect(vendor).toHaveLength(40);
    expect(mockReportError).toHaveBeenCalledWith(expect.any(Error), {
      extra: { phase: "company_search_cache" },
    });
  });

  it("asks for at most forty names a day for one person, however many at once", async () => {
    const names = namesOf(46);
    const vendor = names.map((name) => answerSearch(name));
    const again = await seedAnotherOwner();
    const [mailbox = ""] = organization.owner.email.split("@");
    const sameMailbox = {
      ...again,
      ipAddress: "198.51.100.200",
      user: { id: randomUUID(), email: `${mailbox}+two@example.com` },
    };
    await prisma.user.create({
      data: { ...sameMailbox.user, name: "Roster User", emailVerified: true },
    });
    await prisma.organizationMember.updateMany({
      where: { organizationId: again.organizationId, role: "owner" },
      data: { userId: sameMailbox.user.id },
    });

    const outcomes = await Promise.all(names.map(async (name) => search(name)));

    const refusals = outcomes.filter(({ status }) => status === "refused");
    expect(vendor.flat()).toHaveLength(40);
    expect(refusals).toEqual(Array.from({ length: 6 }, () => LIMIT_REACHED));

    answerSearch("one more");
    await expect(search("one more", sameMailbox)).resolves.toEqual(LIMIT_REACHED);
    await prisma.user.delete({ where: { id: sameMailbox.user.id } });
  });

  it("asks for at most 120 names a day from one network, at the cost of nobody else", async () => {
    const strangers = Array.from({ length: 119 }, async () =>
      countForToday("companySearch", {
        ipAddress,
        user: { email: `${randomUUID()}@studio.example`, id: randomUUID() },
      }),
    );
    expect(await Promise.all(strangers)).not.toContain(null);
    const names = namesOf(42);
    names.forEach((name) => answerSearch(name));

    await expect(search("rival 0")).resolves.toMatchObject({ status: "found" });

    for (let count = 0; count < 41; count += 1) {
      await expect(search("rival 1")).resolves.toEqual(LIMIT_REACHED);
    }

    const elsewhere = { ...owner, ipAddress: "198.51.100.201" };
    await expect(search("rival 1", elsewhere)).resolves.toMatchObject({ status: "found" });
  });

  it("asks nothing when a limit cannot be read, and gives the other places back", async () => {
    const vendor = answerSearch("acme");
    const places = new Map<string, number>();
    respondWith("RATE_LIMITER", "*", async ({ action, name }) => {
      if (name.includes(":network:")) {
        throw new Error("limits unavailable");
      }

      const totalHits = (places.get(name) ?? 0) + (action === "window-release" ? -1 : 1);
      places.set(name, totalHits);
      return { resetAt: Date.now(), totalHits };
    });

    const res = await sendSearch(owner);

    expect(res.status).toBe(httpStatus.INTERNAL_SERVER_ERROR);
    expect(vendor).toEqual([]);
    expect([...places.values()]).toEqual([0, 0]);
  });

  it.each<[string, object, () => Promise<unknown>, () => Promise<unknown>]>([
    [
      "the money of the day is gone",
      LIMIT_REACHED,
      async () => spend("preview:posts", previewConstants.dayBudgetMicros),
      async () => prisma.providerUsage.deleteMany(),
    ],
    [
      "the money of the product is gone",
      LIMIT_REACHED,
      async () => spend("setup:posts", SETUP_CAP_MICROS - SEARCH_MICROS + 1),
      async () => prisma.providerUsage.deleteMany(),
    ],
    [
      "the key is missing",
      UNAVAILABLE,
      async () => {
        env.TREG_TOKEN = undefined;
      },
      async () => {
        env.TREG_TOKEN = "treg-test-key";
      },
    ],
  ])("spends no money and no place while %s", async (_case, refusal, begin, end) => {
    const vendor = answerSearch("acme");
    await begin();
    const before = await costRows(productId);

    for (let count = 0; count < 41; count += 1) {
      await expect(search()).resolves.toEqual(refusal);
    }

    await expect(costRows(productId)).resolves.toEqual(before);
    await end();
    await settleBackgroundWork();
    expect(vendor).toEqual([]);
    expect(mockReportMessage).toHaveBeenCalledTimes(1);
    expect(mockReportError).not.toHaveBeenCalled();
    await expect(search()).resolves.toMatchObject({ status: "found" });
  });

  it("never passes the cap of the product, however many searches run at once", async () => {
    const names = namesOf(8);
    const vendor = names.map((name) => answerSearch(name));
    await spend("setup:posts", SETUP_CAP_MICROS - 2 * SEARCH_MICROS - 1);

    const outcomes = await Promise.all(names.map(async (name) => search(name)));

    expect(outcomes.filter(({ status }) => status === "found")).toHaveLength(2);
    expect(vendor.flat()).toHaveLength(2);
    await expect(spentInSetup()).resolves.toBeLessThanOrEqual(SETUP_CAP_MICROS);
  });

  it("charges a failing vendor at its highest price until the cap is reached", async () => {
    const vendor = answerSearch("acme", vendorDown());
    await spend("setup:posts", SETUP_CAP_MICROS - 2 * SEARCH_MICROS);

    const outcomes = [await search(), await search(), await search()];

    expect(outcomes).toEqual([UNAVAILABLE, UNAVAILABLE, LIMIT_REACHED]);
    expect(vendor).toHaveLength(2);
    await expect(spentInSetup()).resolves.toBe(SETUP_CAP_MICROS);
  });

  it.each<[string, unknown]>([
    ["is down", vendorDown()],
    ["answers something else", { message: RAW_VENDOR_TEXT }],
    ["answers with entries of another shape", { elements: [{ title: RAW_VENDOR_TEXT }] }],
  ])("is unavailable and reported when the vendor %s, and tries again", async (_case, answer) => {
    answerSearch("acme", answer);

    await expect(search()).resolves.toEqual(UNAVAILABLE);
    await settleBackgroundWork();

    expect(mockReportError).toHaveBeenCalledExactlyOnceWith(expect.any(Error), {
      extra: { name: "companySearch", phase: "setup_request", productId },
    });
    expect(reportedErrors()).not.toContain(RAW_VENDOR_TEXT);
    expect(reportedErrors()).not.toContain("acme");

    answerSearch("acme");
    await expect(search()).resolves.toMatchObject({ status: "found" });
  });

  it("does not hide a failure of its own as a failure of the vendor, and reports it once", async () => {
    const err = new Error("D1 down");
    answerSearch("acme");
    vi.spyOn(repositories.providerUsage, "reserveCost").mockRejectedValueOnce(err);

    const res = await sendSearch(owner);
    await settleBackgroundWork();

    expect(res.status).toBe(httpStatus.INTERNAL_SERVER_ERROR);
    expect(mockReportError).toHaveBeenCalledTimes(1);
    expect(mockReportError.mock.calls[0]?.[0]).toBe(err);
  });

  it("finishes, pays and keeps a search whose page was left", async () => {
    const asked = Promise.withResolvers<undefined>();
    const answer = Promise.withResolvers<Response>();
    routeFetch(searchUrl("acme"), async () => {
      asked.resolve(undefined);
      return answer.promise;
    });
    const abandoned = sendSearch(owner);
    await asked.promise;
    await expect(costRows(productId)).resolves.toMatchObject([{ units: 0 }]);

    answer.resolve(foundCompanies());
    await settleBackgroundWork();

    await expect(costRows(productId)).resolves.toEqual([
      { costMicros: SEARCH_MICROS, operation: `setup:${SEARCH_OPERATION}`, units: 1 },
    ]);
    const vendor = answerSearch("acme");
    await expect(search()).resolves.toEqual({ companies: [acmeMatch], status: "found" });
    expect(vendor).toEqual([]);
    await abandoned;
  });

  it("answers though the place of a refused search cannot be given back", async () => {
    await spend("setup:posts", SETUP_CAP_MICROS);
    respondWith("RATE_LIMITER", "*", async ({ action }) => {
      if (action === "window-release") {
        throw new Error("limits unavailable");
      }

      return { resetAt: Date.now(), totalHits: 1 };
    });

    await expect(search()).resolves.toEqual(LIMIT_REACHED);
    expect(mockReportError).toHaveBeenCalledWith(expect.any(Error), {
      extra: { phase: "daily_count_release" },
    });
  });
});

describe("GET /api/organizations/{organizationId}/companies/x-account (integration)", () => {
  const PAGE = "https://linkedin.com/company/globex";
  const socials = {
    linkedin: "https://www.linkedin.com/company/Globex/",
    x: "https://x.com/Globex",
  };

  it("looks a website up once, and answers everyone after that from the cache", async () => {
    const vendor = answerBrand({ name: "Globex Worldwide", socials });
    const company = { domain: "WWW.Globex.Example", name: "Globex" };
    const found = { status: "found", xHandle: "globex" };

    await expect(findXAccount(company)).resolves.toEqual(found);

    await expect(vendor[0]?.json()).resolves.toMatchObject({
      domain: "globex.example",
      type: "by_domain",
    });
    await expect(costRows(productId)).resolves.toEqual([
      expect.objectContaining({ operation: "setup:profile.x_account" }),
    ]);

    await expect(
      findXAccount({ domain: "globex.example", name: "GLOBEX" }, await seedAnotherOwner()),
    ).resolves.toEqual(found);
    expect(vendor).toHaveLength(1);
  });

  it.each<[string, object | null, string | null]>([
    ["the same page", { name: "Globex Worldwide", socials }, "globex"],
    [
      "the same name, without a page",
      { name: "Globex, Inc.", socials: { x: socials.x } },
      "globex",
    ],
    [
      "another page, whatever its name",
      { name: "Globex", socials: { ...socials, linkedin: "https://linkedin.com/company/globe" } },
      null,
    ],
    ["another name, without a page", { name: "Globe", socials: { x: socials.x } }, null],
    ["no name", { socials: { x: socials.x } }, null],
    ["no account", { name: "Globex", socials: { linkedin: PAGE } }, null],
    ["nothing", null, null],
  ])("takes the account of a company found by name only with %s", async (_case, brand, xHandle) => {
    const vendor = answerBrand(brand);

    await expect(findXAccount({ linkedinUrl: PAGE, name: "Globex" })).resolves.toEqual({
      status: "found",
      xHandle,
    });
    await expect(vendor[0]?.json()).resolves.toMatchObject({ name: "Globex", type: "by_name" });
  });

  it("compares names while no page is known, and has nothing for a website without a brand", async () => {
    answerBrand({ name: "Globex GmbH", socials });
    await expect(findXAccount({ name: "Globex" })).resolves.toMatchObject({ xHandle: "globex" });
    await expect(findXAccount({ name: "Globe" })).resolves.toMatchObject({ xHandle: null });

    answerBrand(null);
    await expect(
      findXAccount({ domain: "initech.example", name: "Initech" }),
    ).resolves.toMatchObject({ xHandle: null });
  });

  it.each(["HP", "a".repeat(31)])("asks nothing for the name %j", async (name) => {
    const vendor = answerBrand({ name, socials });

    await expect(findXAccount({ linkedinUrl: PAGE, name })).resolves.toEqual({
      status: "found",
      xHandle: null,
    });
    expect(vendor).toEqual([]);
  });

  it("remembers for a day that a company is unknown", async () => {
    const vendor = answerFetch(BRAND_URL, () =>
      Response.json(
        { error_code: "NOT_FOUND", message: RAW_VENDOR_TEXT },
        { status: httpStatus.NOT_FOUND },
      ),
    );
    const start = Date.now();
    vi.useFakeTimers({ now: start, toFake: ["Date"] });
    const none = { status: "found", xHandle: null };
    await expect(findXAccount({ name: "Globex" })).resolves.toEqual(none);
    const { length } = vendor;

    vi.setSystemTime(start + time.ONE_DAY - time.ONE_MINUTE);
    await expect(findXAccount({ name: "Globex" })).resolves.toEqual(none);
    expect(vendor).toHaveLength(length);

    vi.setSystemTime(start + time.ONE_DAY + time.ONE_MINUTE);
    await expect(findXAccount({ name: "Globex" })).resolves.toEqual(none);
    expect(vendor.length).toBeGreaterThan(length);
    expect(mockReportError).not.toHaveBeenCalled();
  });

  it("says that it is unavailable while the vendor is down, and asks again", async () => {
    answerFetch(BRAND_URL, vendorDown);
    await expect(findXAccount({ name: "Globex" })).resolves.toEqual(UNAVAILABLE);
    expect(reportedErrors()).not.toContain(RAW_VENDOR_TEXT);

    answerBrand({ name: "Globex", socials });
    await expect(findXAccount({ name: "Globex" })).resolves.toMatchObject({ xHandle: "globex" });
  });

  it("takes no missing account from an answer that the vendor did not finish", async () => {
    answerBrand({ name: "Globex", socials: { linkedin: PAGE } }, true);
    await expect(findXAccount({ name: "Globex" })).resolves.toEqual(UNAVAILABLE);

    answerBrand({ name: "Globex", socials }, true);
    await expect(findXAccount({ name: "Globex" })).resolves.toMatchObject({ xHandle: "globex" });
  });

  it("counts with the company searches of the day", async () => {
    const vendor = answerBrand({ name: "Globex", socials });
    const counts = Array.from({ length: 40 }, async () =>
      countForToday("companySearch", { ipAddress, user: organization.owner }),
    );
    expect(await Promise.all(counts)).not.toContain(null);

    await expect(findXAccount({ name: "Globex" })).resolves.toEqual(LIMIT_REACHED);
    expect(vendor).toEqual([]);
  });

  it.each<Record<string, string>>([
    { domain: "globex.example" },
    { domain: "localhost", name: "Globex" },
    { linkedinUrl: "https://linkedin.com/in/jane-doe", name: "Globex" },
  ])("refuses %j without counting anything", async (company) => {
    const res = await sendFindXAccount(company, owner);

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
    expect(durableObjectCalls).toEqual([]);
  });
});

describe("POST /api/organizations/{organizationId}/product/keyword-suggestions (integration)", () => {
  it("adds ten new clean ideas at most, and never repeats a known one", async () => {
    await changeProduct({
      targetCompanySizes: ["1-10"],
      targetCompanyTypes: ["Startup"],
      targetIndustries: ["Design"],
      targetLocations: ["Europe"],
      targetTitles: ["Studio owner"],
    });
    const before = await stored();
    const model = answerIdeas(
      "Invoices LATE",
      "work, unpaid!",
      '"Waiting for Payment"',
      "payment waiting for",
      "https://evil.example",
      "one two three four five six seven eight nine",
      "k".repeat(90),
      ...Array.from({ length: 12 }, (_, index) => `idea number ${String(index)}`),
    );
    const ideas = [
      "waiting for payment",
      ...Array.from({ length: 9 }, (_, index) => `idea number ${String(index)}`),
    ];

    await expect(suggest()).resolves.toMatchObject({
      added: 10,
      product: { keywordSuggestions: ["unpaid work", ...ideas], keywords: ["late invoices"] },
      status: "found",
    });

    await expect(stored()).resolves.toEqual({
      ...before,
      keywordSuggestions: ["unpaid work", ...ideas],
      updatedAt: expect.any(Date),
    });
    expect(model).toHaveLength(1);
    await expect(modelInput(model[0]?.clone())).resolves.toMatchObject({
      company_sizes: ["1-10"],
      company_types: ["Startup"],
      description: "Reminds late payers",
      industries: ["Design"],
      job_titles: ["Studio owner"],
      known_phrases: ["late invoices", "unpaid work"],
      offer: "Chases invoices",
      places: ["Europe"],
    });
    await expect(costRows(productId)).resolves.toEqual([
      { costMicros: 1000, operation: `setup:${IDEAS_OPERATION}`, units: 900 },
    ]);
  });

  it("says so when every idea is known, and changes nothing", async () => {
    const before = await stored();
    answerIdeas("late invoices", "UNPAID work");

    await expect(suggest()).resolves.toMatchObject({ added: 0, status: "found" });
    await expect(stored()).resolves.toEqual(before);
  });

  it("fills the list to its limit, and asks nothing once it is full", async () => {
    const known = Array.from({ length: 38 }, (_, index) => `known phrase ${String(index)}`);
    await changeProduct({ keywordSuggestions: known });
    const model = answerIdeas("first idea", "second idea", "third idea");

    await expect(suggest()).resolves.toMatchObject({
      added: 2,
      product: { keywordSuggestions: [...known, "first idea", "second idea"] },
    });
    const counted = countCalls();

    await expect(suggest()).resolves.toMatchObject({ added: 0, status: "found" });
    expect(model).toHaveLength(1);
    expect(countCalls()).toBe(counted);
  });

  it("keeps what the owner saved during the call, and does not repeat that either", async () => {
    answerModel(
      {},
      {},
      {
        ideas: async () => {
          await request(owner, "PATCH", "product", {
            keywords: ["first idea"],
            targetTitles: ["Bookkeeper"],
          });
          return cheapIdeas("first idea", "second idea");
        },
      },
    );

    await expect(suggest()).resolves.toMatchObject({ added: 1, status: "found" });
    await expect(stored()).resolves.toMatchObject({
      keywordSuggestions: ["unpaid work", "second idea"],
      keywords: ["first idea"],
      targetTitles: ["Bookkeeper"],
    });
  });

  it.each<[string, Prisma.ProductUncheckedUpdateInput | null]>([
    ["is being worked out again", { status: "building" }],
    ["got another website", { url: "https://other.example" }],
    ["got another description", { description: "Draws logos" }],
    ["was deleted", null],
  ])("adds nothing to a product that %s during the call", async (_case, change) => {
    answerModel(
      {},
      {},
      {
        ideas: async () => {
          await (change === null
            ? prisma.product.delete({ where: { id: productId } })
            : changeProduct(change));
          return cheapIdeas("first idea");
        },
      },
    );

    await expect(suggest()).resolves.toEqual(NOT_READY);
    expect((await stored())?.keywordSuggestions ?? ["unpaid work"]).toEqual(["unpaid work"]);
  });

  it("gives up when the product keeps changing", async () => {
    answerIdeas("first idea");
    vi.spyOn(repositories.product, "updateIfUnchanged").mockResolvedValue(null);

    const res = await sendSuggest(owner);

    expect(res.status).toBe(httpStatus.INTERNAL_SERVER_ERROR);
  });

  it.each(["building", "needs_description"] as const)(
    "asks and counts nothing while the product is %s",
    async (status) => {
      await changeProduct({ status });
      const model = answerIdeas("first idea");

      await expect(suggest()).resolves.toEqual(NOT_READY);
      expect(model).toEqual([]);
      expect(countCalls()).toBe(0);
    },
  );

  it.each<[string, Prisma.ProductUncheckedUpdateInput]>([
    ["offer", { offer: "" }],
    ["ideal customer", { icp: "" }],
    ["suggestions", { keywordSuggestions: [] }],
  ])("asks and counts nothing during onboarding while there is no %s", async (_case, change) => {
    await changeProduct(change);
    const before = await stored();
    const model = answerIdeas("first idea");

    await expect(suggest()).resolves.toEqual(NOT_READY);
    await subscribe();
    await expect(suggest()).resolves.toEqual(NOT_READY);

    expect(model).toEqual([]);
    expect(countCalls()).toBe(0);
    await expect(costRows(productId)).resolves.toEqual([]);
    await expect(stored()).resolves.toEqual(before);
  });

  it("waits for the new customer after the description was changed", async () => {
    const model = answerIdeas("first idea");
    const res = await request(owner, "PATCH", "product", { description: "Draws logos" });
    expect(res.status).toBe(httpStatus.OK);

    await expect(suggest()).resolves.toEqual(NOT_READY);
    expect(model).toEqual([]);
    await expect(stored()).resolves.toMatchObject({ keywordSuggestions: ["unpaid work"] });
  });

  it("finds the first ideas of a paying organization whose onboarding is finished", async () => {
    await subscribe();
    await changeProduct({ icp: "", keywordSuggestions: [], offer: "", onboardingStep: null });
    answerIdeas("first idea");

    await expect(suggest()).resolves.toMatchObject({
      added: 1,
      product: { keywordSuggestions: ["first idea"] },
    });
  });

  it("finishes, pays and stores the ideas of a page that was left", async () => {
    const asked = Promise.withResolvers<undefined>();
    const answer = Promise.withResolvers<Response>();
    answerModel(
      {},
      {},
      {
        ideas: async () => {
          asked.resolve(undefined);
          return answer.promise;
        },
      },
    );
    const abandoned = sendSuggest(owner);
    await asked.promise;
    await expect(costRows(productId)).resolves.toMatchObject([{ units: 0 }]);

    answer.resolve(cheapIdeas("first idea"));
    await settleBackgroundWork();

    await expect(costRows(productId)).resolves.toEqual([
      { costMicros: 1000, operation: `setup:${IDEAS_OPERATION}`, units: 900 },
    ]);
    await expect(stored()).resolves.toMatchObject({
      keywordSuggestions: ["unpaid work", "first idea"],
    });
    await abandoned;
  });

  it("asks the model five times a day for one person, and twenty for one network", async () => {
    const model = answerIdeas("late invoices");

    for (let count = 0; count < 5; count += 1) {
      await expect(suggest()).resolves.toMatchObject({ status: "found" });
    }

    await expect(suggest()).resolves.toEqual(LIMIT_REACHED);
    expect(model).toHaveLength(5);

    const others = [await seedAnotherOwner(), await seedAnotherOwner(), await seedAnotherOwner()];

    for (const other of others) {
      for (let count = 0; count < 5; count += 1) {
        await expect(suggest(other)).resolves.toMatchObject({ status: "found" });
      }
    }

    await expect(suggest(await seedAnotherOwner())).resolves.toEqual(LIMIT_REACHED);
    expect(model).toHaveLength(20);
  });

  it("asks once, and never passes the cap, however many fail at once", async () => {
    const model = answerModel({}, {}, { ideas: vendorDown() });

    const outcomes = await Promise.all(Array.from({ length: 5 }, async () => suggest()));

    const failed = outcomes.filter(
      (outcome) => "reason" in outcome && outcome.reason !== "limit_reached",
    );
    expect(failed.length).toBeGreaterThan(0);
    expect(failed).toEqual(failed.map(() => UNAVAILABLE));
    expect(model).toHaveLength(failed.length);
    await expect(spentInSetup()).resolves.toBeLessThanOrEqual(SETUP_CAP_MICROS);
    await expect(suggest()).resolves.toEqual(LIMIT_REACHED);
    expect(reportedErrors()).not.toContain(RAW_VENDOR_TEXT);
  });

  it("counts a call without an answer for a day, and one with an answer for ever", async () => {
    const timeout = async () => Promise.reject(new DOMException("Timed out", "TimeoutError"));
    answerModel({}, {}, { ideas: timeout });
    await expect(suggest()).resolves.toEqual(UNAVAILABLE);
    await expect(suggest()).resolves.toEqual(UNAVAILABLE);
    await expect(suggest()).resolves.toEqual(LIMIT_REACHED);

    const isUnanswered = { productId, units: 0 };
    await prisma.providerUsage.updateMany({
      where: isUnanswered,
      data: { createdAt: new Date(Date.now() - time.ONE_DAY + time.ONE_MINUTE) },
    });
    await expect(suggest()).resolves.toEqual(LIMIT_REACHED);

    await prisma.providerUsage.updateMany({
      where: isUnanswered,
      data: { createdAt: new Date(Date.now() - time.ONE_DAY) },
    });
    answerIdeas("chase a client");
    await expect(suggest()).resolves.toMatchObject({ added: 1, status: "found" });

    await prisma.providerUsage.updateMany({
      where: { productId, units: { gt: 0 } },
      data: { costMicros: SETUP_CAP_MICROS, createdAt: new Date(Date.now() - time.ONE_YEAR) },
    });
    await expect(suggest()).resolves.toEqual(LIMIT_REACHED);
  });

  it("is unavailable without a key, and reports that once", async () => {
    const { OPENROUTER_API_KEY: key } = env;
    env.OPENROUTER_API_KEY = undefined;

    try {
      await expect(suggest()).resolves.toEqual(UNAVAILABLE);
      await expect(suggest()).resolves.toEqual(UNAVAILABLE);
    } finally {
      env.OPENROUTER_API_KEY = key;
    }

    await settleBackgroundWork();
    expect(mockReportMessage).toHaveBeenCalledExactlyOnceWith(expect.any(String), "warning", {
      extra: { missing: ["OPENROUTER_API_KEY"] },
    });
  });
});

describe.each([
  { ask: sendSearch, name: "the company search", operation: SEARCH_OPERATION },
  { ask: sendSuggest, name: "the keyword ideas", operation: IDEAS_OPERATION },
])("who may use $name (integration)", ({ ask, operation }) => {
  const MaxPriceSchema = z.object({ provider: z.object({ max_price: z.object({}) }) });
  let vendor: Request[];
  let model: Request[];

  beforeEach(() => {
    vendor = answerSearch("acme");
    model = answerIdeas("first idea");
  });

  function askerOf(user: SessionTestUser | null): Asker {
    return { organizationId: organization.organizationId, user };
  }

  async function expectNothingAsked(): Promise<void> {
    expect([...vendor, ...model]).toEqual([]);
    expect(durableObjectCalls).toEqual([]);
    await expect(costRows(productId)).resolves.toEqual([]);
  }

  async function askLogged(asker: Asker): Promise<{ lines: string[]; res: Response }> {
    let res = new Response();
    const lines = await captureConsoleLines(async () => {
      res = await ask(asker);
    });

    return { lines, res };
  }

  async function expectRefusal(user: SessionTestUser | null): Promise<void> {
    const res = await ask(askerOf(user));
    expect(res.status).toBe(httpStatus.OK);
    await expect(res.json()).resolves.toEqual({ data: NOT_ALLOWED, success: true });
  }

  async function expectError(
    user: SessionTestUser | null,
    status: number,
    message: string,
  ): Promise<void> {
    const res = await ask(askerOf(user));
    expect(res.status).toBe(status);
    expect(ErrorResponseSchema.parse(await res.json()).message).toBe(message);
  }

  it("gives up on a hanging vendor within the time that waitUntil leaves, and keeps its cost reserved", async () => {
    const timeout = new DOMException("Timed out", "TimeoutError");
    routeFetch(searchUrl("acme"), async () => Promise.reject(timeout));
    answerModel({}, {}, { ideas: async () => Promise.reject(timeout) });

    const { lines, res } = await askLogged(owner);
    await settleBackgroundWork();

    await expect(res.json()).resolves.toEqual({ data: UNAVAILABLE, success: true });
    expect(loggedLines(lines, "request")).toMatchObject([
      { refusal: "unavailable", status: httpStatus.OK },
    ]);
    expect(mockReportError).toHaveBeenCalledTimes(1);
    expect(reportedErrors()).toContain("did not answer within 25 seconds");
    await expect(costRows(productId)).resolves.toEqual([
      expect.objectContaining({ operation: `setup:${operation}`, units: 0 }),
    ]);
  });

  it("hides an organization from guests and strangers", async () => {
    await expectError(null, httpStatus.UNAUTHORIZED, errors.UNAUTHORIZED);
    await expectError(await seedUser(), httpStatus.NOT_FOUND, errors.NOT_FOUND);
    await expectNothingAsked();
  });

  it("lets nobody but the owner spend before the organization pays", async () => {
    const { admin, member } = organization;

    for (const user of [admin, member]) {
      await expectError(user, httpStatus.PAYMENT_REQUIRED, errors.ORGANIZATION_ACCESS_RESTRICTED);
    }

    await expectNothingAsked();
  });

  it("refuses an owner whose onboarding is finished, or never began", async () => {
    await changeProduct({ onboardingStep: null });
    await expectRefusal(organization.owner);

    await prisma.product.delete({ where: { id: productId } });
    await expectRefusal(organization.owner);
    await expectNothingAsked();
  });

  it("refuses the owner of an organization whose plan ended", async () => {
    await subscribe();
    await endPlan(organization);

    await expectRefusal(organization.owner);
    await expectNothingAsked();
  });

  it("lets owners and admins of a paying organization in, at its own cost", async () => {
    await subscribe();
    await changeProduct({ onboardingStep: null });
    await expectError(organization.member, httpStatus.FORBIDDEN, errors.FORBIDDEN);
    await expectNothingAsked();

    const res = await ask(askerOf(organization.admin));
    await expect(res.json()).resolves.toMatchObject({ data: { status: "found" } });

    await expect(costRows(productId)).resolves.toEqual([expect.objectContaining({ operation })]);
    await expect(repositories.providerUsage.costMicrosSince(new Date(0))).resolves.toBeGreaterThan(
      0,
    );

    for (const request of vendor) {
      expect(request.headers.get("x-treg-route-max-cost")).toBe("0.004");
    }

    for (const request of model) {
      expect(MaxPriceSchema.safeParse(await request.json()).success).toBe(true);
    }

    serveDurableObjects();
    const ownerRes = await ask(askerOf(organization.owner));
    await expect(ownerRes.json()).resolves.toMatchObject({ data: { status: "found" } });
  });
});
