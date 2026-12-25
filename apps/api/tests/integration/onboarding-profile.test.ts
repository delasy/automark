import type { Prisma } from "@huglead/db";
import { errors, httpStatus, time, toneVoices } from "@huglead/shared/constants";
import {
  type ErrorResponse,
  type OrganizationDto,
  OrganizationResponseSchema,
  type ProductAnalysisDto,
  ProductAnalysisResponseSchema,
  type ProductDto,
  ProductResponseSchema,
} from "@huglead/shared/dtos";
import { randomUUID } from "node:crypto";
import type { LookupAddress } from "node:dns";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sentJobs } from "../helpers/cloudflare-workers.js";
import {
  acmePage,
  acmeProfile,
  answerBrands,
  answerModel,
  answerScrape,
  deliverBuildJobs,
  modelInput,
  SCRAPE_URL,
} from "../helpers/engine-profile.js";
import { resetEngine } from "../helpers/engine-source.js";
import { installFetchRoutes, routeFetch } from "../helpers/fetch-routes.js";
import {
  type OrganizationRoster,
  removeSeededOrganizations,
  seedPaidOrganization,
  seedUser,
} from "../helpers/organization-roster.js";
import { subscribePaying } from "../helpers/preview.js";
import { sessionFor, type SessionTestUser } from "../helpers/session-client.js";

const { mockGetSession, mockLookup } = vi.hoisted(() => {
  process.env.CONTEXT_DEV_API_KEY = "context-test-key";
  process.env.OPENROUTER_API_KEY = "openrouter-test-key";

  return {
    mockGetSession: vi.fn<() => Promise<unknown>>(),
    mockLookup: vi.fn<(hostname: string) => Promise<LookupAddress[]>>(),
  };
});

vi.mock("node:dns/promises", () => ({ lookup: mockLookup }));
vi.mock("../../src/lib/auth.js", () => ({
  auth: {
    api: { getSession: async () => ({ headers: new Headers(), response: await mockGetSession() }) },
    handler: vi.fn(),
  },
}));

const { app } = await import("../../src/app.js");
const { prisma, repositories } = await import("@huglead/db");
const { resumePaidWork } = await import("../../src/engine/preview/resume-paid-work.js");

const ANALYSIS = "product/analysis";
const MANUAL = "product/manual";
const PUBLIC_ADDRESS: LookupAddress = { address: "203.0.113.10", family: 4 };
const NO_ACCOUNTS = {
  companyLinkedinUrl: null,
  companyXHandle: null,
  personalLinkedinUrl: null,
  personalXHandle: null,
};
const PAGED_RIVAL = {
  name: "Paged",
  domain: null,
  linkedinUrl: "https://linkedin.com/company/paged",
  xHandle: null,
};
const TARGETING = {
  targetTitles: ["Studio owner"],
  targetIndustries: ["Design"],
  targetLocations: ["Europe"],
  targetCompanyTypes: ["Startup"],
  targetCompanySizes: ["1-10"],
  keywords: ["late invoices"],
  keywordSuggestions: ["unpaid work"],
  exclusions: ["agencies"],
  competitors: [PAGED_RIVAL],
};
const TYPED_PROFILE = {
  name: "Fern & Co",
  industry: "Design",
  description: "We draw logos for cafes that open this year.",
  keyFeatures: ["Logos in a week"],
  socialProof: [],
};

type ProductColumns = Partial<Prisma.ProductUncheckedCreateInput>;
type OrganizationOwner = Pick<OrganizationRoster, "organizationId" | "owner">;

let organization: OrganizationRoster;
let addressCount = 0;
let ipAddress: string;

async function send(
  user: SessionTestUser | null,
  method: string,
  path: string,
  body: object,
): Promise<Response> {
  mockGetSession.mockResolvedValue(user === null ? null : sessionFor(user));

  return app.request(`/api/organizations${path}`, {
    method,
    headers: { "cf-connecting-ip": ipAddress, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function post(
  path: string,
  body: object,
  user: SessionTestUser | null = organization.owner,
): Promise<Response> {
  return send(user, "POST", `/${organization.organizationId}/${path}`, body);
}

async function save(
  body: object,
  { organizationId, owner }: OrganizationOwner = organization,
): Promise<ProductDto> {
  const res = await send(owner, "PATCH", `/${organizationId}/product`, body);
  expect(res.status).toBe(httpStatus.OK);
  return ProductResponseSchema.parse(await res.json()).data;
}

async function analyze(website = "acme.example"): Promise<ProductAnalysisDto> {
  const res = await post(ANALYSIS, { website });
  expect(res.status).toBe(httpStatus.OK);
  return ProductAnalysisResponseSchema.parse(await res.json()).data;
}

async function startByHand(body: object = {}): Promise<ProductDto> {
  const res = await post(MANUAL, body);
  expect(res.status).toBe(httpStatus.OK);
  return ProductResponseSchema.parse(await res.json()).data;
}

async function startOrganization(
  user: SessionTestUser,
  body: { id: string; website: string | null },
): Promise<Response> {
  return send(user, "POST", "/onboarding", body);
}

async function startedOrganization(
  user: SessionTestUser,
  website: string | null = null,
  id: string = randomUUID(),
): Promise<OrganizationDto> {
  const res = await startOrganization(user, { id, website });
  expect(res.status).toBe(httpStatus.OK);
  return OrganizationResponseSchema.parse(await res.json()).data;
}

async function expectError(res: Response, status: number, message: string): Promise<void> {
  expect({ status: res.status, message: ((await res.json()) as ErrorResponse).message }).toEqual({
    status,
    message,
  });
}

async function endSubscription(): Promise<void> {
  await prisma.organizationSubscription.deleteMany({
    where: { organizationId: organization.organizationId },
  });
}

async function seedProduct(columns: ProductColumns = {}): Promise<string> {
  const { id } = await prisma.product.create({
    data: {
      organizationId: organization.organizationId,
      url: "https://acme.example",
      name: "Acme",
      description: "Reminds late payers",
      offer: "Chases invoices",
      icp: "Small studios",
      competitors: [],
      painPoints: ["clients pay late"],
      exclusions: [],
      onboardingStep: "profile",
      status: "ready",
      ...columns,
    },
  });

  return id;
}

async function stored() {
  return repositories.product.findByOrganizationId(organization.organizationId);
}

async function storedOrganization(id: string = organization.organizationId) {
  return prisma.organization.findUniqueOrThrow({ where: { id } });
}

async function organizationsOf({ id: userId }: SessionTestUser) {
  return prisma.organization.findMany({
    where: { members: { some: { userId } } },
    orderBy: { createdAt: "asc" },
  });
}

async function deleteStartedOrganizations(user: SessionTestUser): Promise<void> {
  await prisma.organization.deleteMany({ where: { members: { some: { userId: user.id } } } });
}

function answerWebsite(): Request[] {
  answerScrape(acmePage);
  answerBrands({
    "acme.example": {
      linkedin: "https://www.linkedin.com/company/Acme/",
      x: "https://twitter.com/acme",
    },
    "rival.example": { linkedin: "https://linkedin.com/company/rival" },
  });

  return answerModel(acmeProfile);
}

beforeEach(async () => {
  addressCount += 1;
  ipAddress = `198.51.100.${String(addressCount)}`;
  mockLookup.mockReset().mockResolvedValue([PUBLIC_ADDRESS]);
  installFetchRoutes();
  await resetEngine();
  organization = await seedPaidOrganization();
  await endSubscription();
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await removeSeededOrganizations();
});

afterAll(async () => {
  await resetEngine();
  await prisma.$disconnect();
});

describe("POST /api/organizations/{organizationId}/product/analysis (integration)", () => {
  it("describes the company from its website, and starts no search", async () => {
    answerWebsite();

    await expect(analyze()).resolves.toMatchObject({
      product: { onboardingStep: "website", status: "building", website: "https://acme.example" },
      status: "started",
    });
    await expect(deliverBuildJobs()).resolves.toEqual(["acknowledged"]);

    await expect(stored()).resolves.toMatchObject({
      name: "Acme",
      industry: acmeProfile.industry,
      description: acmeProfile.description,
      keyFeatures: acmeProfile.key_features,
      socialProof: acmeProfile.social_proof,
      painPoints: acmeProfile.pain_points,
      ownAccounts: {
        ...NO_ACCOUNTS,
        companyLinkedinUrl: "https://linkedin.com/company/acme",
        companyXHandle: "acme",
      },
      onboardingStep: "website",
      status: "ready",
    });
    await expect(prisma.productQuery.count()).resolves.toBe(0);
    await expect(storedOrganization()).resolves.toMatchObject({ name: "Roster Organization" });
  });

  it("leaves the description to the owner when none could be written", async () => {
    answerWebsite();
    answerModel({ ...acmeProfile, description: "" });
    await analyze();
    await deliverBuildJobs();

    await expect(stored()).resolves.toMatchObject({ name: "Acme", description: null });
  });

  it("stores only clean text within its limits from a hostile page", async () => {
    answerScrape(acmePage);
    answerBrands({});
    answerModel({
      ...acmeProfile,
      competitors: [],
      description: `See https://evil.example now ${"d".repeat(3000)}`,
      key_features: ["www.evil.example", ...Array.from({ length: 9 }, () => "f".repeat(300))],
      social_proof: ["\u202E", ...Array.from({ length: 9 }, () => "s".repeat(300))],
    });

    await analyze();
    await deliverBuildJobs();

    await expect(stored()).resolves.toMatchObject({
      description: `See now ${"d".repeat(592)}`,
      keyFeatures: Array(6).fill("f".repeat(160)),
      socialProof: Array(5).fill("s".repeat(160)),
      status: "ready",
    });
  });

  it("stores competitors that can be saved as they are, though two share a LinkedIn page", async () => {
    const page = "https://linkedin.com/company/rival";
    answerWebsite();
    answerModel({
      ...acmeProfile,
      competitors: [
        { name: "Rival", domain: "rival.example" },
        { name: "Rival Lite", domain: "lite.example" },
      ],
    });
    answerBrands({
      "rival.example": { linkedin: page },
      "lite.example": { linkedin: page, x: "https://x.com/rival_lite" },
    });
    await analyze();
    await deliverBuildJobs();

    const competitors = [
      { name: "Rival", domain: "rival.example", linkedinUrl: page, xHandle: null },
      { name: "Rival Lite", domain: "lite.example", linkedinUrl: null, xHandle: "rival_lite" },
    ];
    await expect(stored()).resolves.toMatchObject({ competitors });
    await expect(save({ competitors })).resolves.toMatchObject({ competitors });
  });

  it("starts over for another website, and keeps only what the owner chose", async () => {
    await seedProduct({
      ...TARGETING,
      campaignGoal: "meetings",
      industry: "Design",
      keyFeatures: ["reminders"],
      ownAccounts: { ...NO_ACCOUNTS, companyXHandle: "acme", personalXHandle: "ada" },
      socialProof: ["500 studios"],
      tone: "direct",
      voice: toneVoices.direct,
    });

    await expect(analyze("other.example")).resolves.toMatchObject({
      product: {
        campaignGoal: "meetings",
        description: null,
        industry: null,
        keyFeatures: [],
        ownAccounts: { ...NO_ACCOUNTS, personalXHandle: "ada" },
        painPoints: [],
        socialProof: [],
        tone: "direct",
        voice: toneVoices.direct,
        targetTitles: [],
        targetIndustries: [],
        targetLocations: [],
        targetCompanyTypes: [],
        targetCompanySizes: [],
        keywords: [],
        keywordSuggestions: [],
        exclusions: [],
        competitors: [],
        website: "https://other.example",
      },
      status: "started",
    });
  });

  it("replaces the message templates written for the first website", async () => {
    answerWebsite();
    await analyze();
    await deliverBuildJobs();
    answerModel({
      ...acmeProfile,
      templates: {
        ...acmeProfile.templates,
        direct: {
          ...acmeProfile.templates.direct,
          text: "{signal} is why we built Other. Try it?",
        },
      },
    });
    answerBrands({});

    await analyze("other.example");
    await deliverBuildJobs();

    const product = await stored();
    const templates = await repositories.messageTemplate.listByProductId(product?.id ?? "");
    expect(templates).toHaveLength(3);
    expect(templates[0]).toMatchObject({ text: "{signal} is why we built Other. Try it?" });
  });

  it.each([
    ["10.0.0.1", "not_public"],
    ["gone.example", "not_found"],
  ])("says why it refuses the website %s", async (website, reason) => {
    mockLookup.mockRejectedValue(new Error("ENOTFOUND"));

    await expect(analyze(website)).resolves.toEqual({ reason, status: "refused" });
    await expect(stored()).resolves.toBeNull();
  });

  it("refuses the fourth analysis of a day, and leaves the last profile alone", async () => {
    for (const website of ["one.example", "two.example", "three.example"]) {
      await expect(analyze(website)).resolves.toMatchObject({ status: "started" });
      await startByHand();
    }

    const before = await stored();
    await expect(analyze("four.example")).resolves.toEqual({
      reason: "limit_reached",
      status: "refused",
    });
    await expect(stored()).resolves.toEqual(before);
  });

  it("never touches a finished product, paid for or not", async () => {
    await seedProduct({ onboardingStep: null });
    const before = await stored();
    const refusal = { reason: "not_allowed", status: "refused" };

    await expect(analyze()).resolves.toEqual(refusal);
    await subscribePaying(organization.organizationId);
    await expect(analyze()).resolves.toEqual(refusal);

    await expect(stored()).resolves.toEqual(before);
    expect(sentJobs).toEqual([]);
  });
});

describe("POST /api/organizations/{organizationId}/product/manual (integration)", () => {
  it("creates an empty profile without a website, and spends nothing", async () => {
    await expect(startByHand({ website: null })).resolves.toMatchObject({
      name: "",
      onboardingStep: "profile",
      status: "needs_description",
      website: null,
    });
    expect(sentJobs).toEqual([]);
  });

  it("opens a product that onboarding never reached on its profile", async () => {
    await seedProduct({ name: "acme.example", offer: "", icp: "", onboardingStep: null });

    await expect(startByHand({ website: null })).resolves.toMatchObject({
      name: "",
      onboardingStep: "profile",
      website: null,
    });
  });

  it("makes one product from two requests at once", async () => {
    const [first, second] = await Promise.all([startByHand(), startByHand()]);

    expect(first?.id).toBe(second?.id);
  });

  it("stops a running analysis, whose late answer changes nothing", async () => {
    answerWebsite();
    answerModel(async () => {
      await startByHand();
      return acmeProfile;
    });
    await analyze();

    await deliverBuildJobs();

    await expect(stored()).resolves.toMatchObject({
      description: null,
      offer: "",
      onboardingStep: "website",
      status: "needs_description",
      url: "https://acme.example",
    });
  });

  it("keeps a described product ready, which a later payment then builds", async () => {
    await seedProduct({ offer: "", icp: "", status: "building" });

    await expect(startByHand()).resolves.toMatchObject({ offer: "", status: "ready" });

    await subscribePaying(organization.organizationId);
    await resumePaidWork(organization.organizationId);
    await expect(stored()).resolves.toMatchObject({ status: "building" });
  });

  it("asks the model nothing about a website whose analysis was stopped", async () => {
    const model = answerWebsite();
    routeFetch(SCRAPE_URL, async () => {
      await startByHand();
      return Response.json(acmePage, { headers: { "X-Credits-Used": "1" } });
    });
    await analyze();

    await deliverBuildJobs();

    expect(model).toEqual([]);
    await expect(stored()).resolves.toMatchObject({ status: "needs_description" });
  });

  it("leaves the build of an organization alone that is paid for at that moment", async () => {
    await seedProduct({ offer: "", onboardingStep: "payment" });
    mockLookup.mockImplementation(async () => {
      await subscribePaying(organization.organizationId);
      await resumePaidWork(organization.organizationId);
      return [PUBLIC_ADDRESS];
    });

    await expectError(
      await post(MANUAL, { website: "acme.example" }),
      httpStatus.CONFLICT,
      errors.CONFLICT,
    );
    await expect(stored()).resolves.toMatchObject({ status: "building" });
  });

  it("keeps a website that is not live yet, but none that is not public", async () => {
    mockLookup.mockRejectedValue(new Error("ENOTFOUND"));

    await expect(startByHand({ website: "soon.example" })).resolves.toMatchObject({
      name: "soon.example",
      website: "https://soon.example",
    });
    await expectError(
      await post(MANUAL, { website: "10.0.0.1" }),
      httpStatus.BAD_REQUEST,
      errors.WEBSITE_NOT_PUBLIC,
    );
  });

  it("keeps the typed profile when the website goes, and clears what was read from it", async () => {
    await seedProduct();

    await expect(startByHand()).resolves.toMatchObject({ offer: "Chases invoices" });
    await expect(startByHand({ website: null })).resolves.toMatchObject({
      name: "Acme",
      description: "Reminds late payers",
      idealCustomer: "",
      offer: "",
      status: "ready",
      website: null,
    });
  });

  it.each<[string, ProductColumns, boolean]>([
    ["a finished product", { onboardingStep: null }, false],
    ["an open preview", { previewEndsAt: new Date(Date.now() + time.ONE_MINUTE) }, false],
    ["a subscription", {}, true],
  ])("refuses an organization with %s", async (_case, columns, isPaying) => {
    await seedProduct(columns);

    if (isPaying) {
      await subscribePaying(organization.organizationId);
    }

    const before = await stored();
    await expectError(await post(MANUAL, { website: null }), httpStatus.CONFLICT, errors.CONFLICT);
    await expect(stored()).resolves.toEqual(before);
  });

  it("gives up when the product keeps changing", async () => {
    await seedProduct();
    vi.spyOn(repositories.product, "updateIfUnchanged").mockResolvedValue(null);

    const res = await post(MANUAL, { website: null });

    expect(res.status).toBe(httpStatus.INTERNAL_SERVER_ERROR);
  });
});

describe("who may describe the product during onboarding (integration)", () => {
  it.each([
    [ANALYSIS, { website: "acme.example" }],
    [MANUAL, {}],
  ])("lets only the owner use %s", async (path, body) => {
    const stranger = await seedUser();

    await expectError(await post(path, body, null), httpStatus.UNAUTHORIZED, errors.UNAUTHORIZED);
    await expectError(await post(path, body, stranger), httpStatus.NOT_FOUND, errors.NOT_FOUND);

    for (const user of [organization.admin, organization.member]) {
      await expectError(
        await post(path, body, user),
        httpStatus.PAYMENT_REQUIRED,
        errors.ORGANIZATION_ACCESS_RESTRICTED,
      );
    }

    await subscribePaying(organization.organizationId);
    await expectError(
      await post(path, body, organization.admin),
      httpStatus.FORBIDDEN,
      errors.FORBIDDEN,
    );

    await expect(stored()).resolves.toBeNull();
    expect(sentJobs).toEqual([]);
  });
});

describe("saving the profile during onboarding (integration)", () => {
  it("names the organization after the company, and its page after that", async () => {
    await startByHand({ website: null });

    await expect(save(TYPED_PROFILE)).resolves.toMatchObject({ ...TYPED_PROFILE, status: "ready" });

    const named = await storedOrganization();
    expect(named).toMatchObject({ name: "Fern & Co", slug: expect.stringMatching(/^fern-co/) });

    await save({ ...TYPED_PROFILE, industry: "Consulting" });
    await expect(storedOrganization()).resolves.toMatchObject({ slug: named.slug });
  });

  it("gives a second company with the same name another page", async () => {
    const other = await seedPaidOrganization();
    const slug = `taken-${randomUUID().slice(0, 8)}`;
    await prisma.organization.update({ where: { id: other.organizationId }, data: { slug } });
    await startByHand({ website: null });

    await save({ ...TYPED_PROFILE, name: slug });

    const { slug: given } = await storedOrganization();
    expect(given).toMatch(new RegExp(`^${slug}-[0-9a-f]{8}$`));
  });

  it("keeps the offer while the description stays, and clears only that when it changes", async () => {
    await seedProduct(TARGETING);

    await expect(
      save({ name: "Acme Pay", description: "Reminds late payers" }),
    ).resolves.toMatchObject({ idealCustomer: "Small studios", offer: "Chases invoices" });
    await expect(save({ description: "Pays invoices early" })).resolves.toMatchObject({
      ...TARGETING,
      idealCustomer: "",
      offer: "",
      status: "ready",
    });
  });

  it("leaves the organization and the offer alone outside onboarding", async () => {
    await seedProduct({ onboardingStep: null });

    await expect(
      save({ name: "Renamed", description: "Pays invoices early" }),
    ).resolves.toMatchObject({ offer: "Chases invoices" });
    await expect(storedOrganization()).resolves.toMatchObject({ name: "Roster Organization" });
  });

  it("lets a better description start the build that a paid profile still waits for", async () => {
    await seedProduct({ offer: "", onboardingStep: "payment", status: "needs_description" });
    await subscribePaying(organization.organizationId);

    await expect(
      save({ name: "Renamed", description: "Pays invoices early" }),
    ).resolves.toMatchObject({ onboardingStep: "payment", status: "ready" });
    await expect(storedOrganization()).resolves.toMatchObject({ name: "Roster Organization" });
  });

  it("stores goals, the voice of the tone and the accounts in one form", async () => {
    await seedProduct();

    await expect(
      save({
        campaignGoal: "meetings",
        ownAccounts: {
          companyLinkedinUrl: "www.linkedin.com/company/Acme/about",
          companyXHandle: "@acme",
          personalLinkedinUrl: null,
          personalXHandle: "https://twitter.com/ada",
        },
        tone: "direct",
      }),
    ).resolves.toMatchObject({
      campaignGoal: "meetings",
      ownAccounts: {
        companyLinkedinUrl: "https://linkedin.com/company/acme",
        companyXHandle: "acme",
        personalLinkedinUrl: null,
        personalXHandle: "ada",
      },
      tone: "direct",
      voice: toneVoices.direct,
    });

    const res = await send(organization.owner, "PATCH", `/${organization.organizationId}/product`, {
      ownAccounts: { ...NO_ACCOUNTS, companyLinkedinUrl: "linkedin.com/in/ada" },
    });
    expect(res.status).toBe(httpStatus.BAD_REQUEST);
  });

  it("builds an offer and searches from the typed profile once it is paid for", async () => {
    const model = answerModel({ ...acmeProfile, name: "Not This" });
    await startByHand({ website: null });
    await save(TYPED_PROFILE);
    await save({
      campaignGoal: "meetings",
      competitors: [PAGED_RIVAL],
      painPoints: ["logos look alike"],
      tone: "professional",
    });

    await subscribePaying(organization.organizationId);
    await resumePaidWork(organization.organizationId);
    await deliverBuildJobs();

    await expect(modelInput(model[0])).resolves.toMatchObject({
      description: TYPED_PROFILE.description,
      founder_details: {
        name: TYPED_PROFILE.name,
        industry: TYPED_PROFILE.industry,
        key_features: TYPED_PROFILE.keyFeatures,
        pain_points: ["logos look alike"],
      },
      website: null,
    });
    await expect(stored()).resolves.toMatchObject({
      ...TYPED_PROFILE,
      competitors: [PAGED_RIVAL],
      icp: acmeProfile.ideal_customer,
      offer: acmeProfile.offer,
      onboardingStep: null,
      painPoints: ["logos look alike"],
      status: "ready",
      voice: toneVoices.professional,
    });
    await expect(prisma.productQuery.count()).resolves.toBeGreaterThan(0);
  });
});

describe("POST /api/organizations/onboarding (integration)", () => {
  it("creates one organization however often it is asked, and leaves the others alone", async () => {
    const { organizationId, owner } = organization;
    await prisma.user.update({
      where: { id: owner.id },
      data: { lastOrganizationId: organizationId },
    });
    await seedProduct({ onboardingStep: null });
    const before = [await stored(), await storedOrganization()];
    const id = randomUUID();

    const [first] = await Promise.all([
      startedOrganization(owner, "other.example", id),
      startedOrganization(owner, "other.example", id),
    ]);
    const again = await startedOrganization(owner, null, id);

    expect(first).toMatchObject({ id, onboardingRequired: true, viewerRole: "owner" });
    expect(again).toEqual(first);
    await expect(organizationsOf(owner)).resolves.toHaveLength(2);
    expect([await stored(), await storedOrganization()]).toEqual(before);
    await expect(prisma.user.findUniqueOrThrow({ where: { id: owner.id } })).resolves.toMatchObject(
      { lastOrganizationId: organizationId },
    );
    await deleteStartedOrganizations(owner);
  });

  it.each([
    ["10.0.0.1", errors.WEBSITE_NOT_PUBLIC],
    ["gone.example", errors.WEBSITE_NOT_FOUND],
  ])("creates nothing for the website %s", async (website, message) => {
    mockLookup.mockRejectedValue(new Error("ENOTFOUND"));
    const user = await seedUser();

    await expectError(
      await startOrganization(user, { id: randomUUID(), website }),
      httpStatus.BAD_REQUEST,
      message,
    );
    await expect(organizationsOf(user)).resolves.toEqual([]);
  });

  it("refuses a third unpaid organization, and an id that is someone else's", async () => {
    const user = await seedUser();
    await expectError(
      await startOrganization(user, { id: organization.organizationId, website: null }),
      httpStatus.CONFLICT,
      errors.ORGANIZATION_LIMIT_REACHED,
    );
    await startedOrganization(user);
    await startedOrganization(user);

    await expectError(
      await startOrganization(user, { id: randomUUID(), website: null }),
      httpStatus.CONFLICT,
      errors.ORGANIZATION_LIMIT_REACHED,
    );

    await expect(organizationsOf(user)).resolves.toHaveLength(2);
    await deleteStartedOrganizations(user);
  });
});
