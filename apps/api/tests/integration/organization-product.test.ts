import type { Prisma } from "@huglead/db";
import { errors, httpStatus, productLimits } from "@huglead/shared/constants";
import {
  KeywordsWithoutRoomResponseSchema,
  ProductResponseSchema,
  type ErrorResponse,
  type ProductDto,
} from "@huglead/shared/dtos";
import type { UpdateProductBody } from "@huglead/shared/validators";
import { randomUUID } from "node:crypto";
import type { LookupAddress } from "node:dns";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { failNextSend, sentJobs } from "../helpers/cloudflare-workers.js";
import {
  acmePage,
  acmeProfile,
  answerModel,
  answerScrape,
  deliverBuildJobs,
  whileNextProductIsChanged,
} from "../helpers/engine-profile.js";
import { memorySource, resetEngine } from "../helpers/engine-source.js";
import { installFetchRoutes } from "../helpers/fetch-routes.js";
import {
  endPlan,
  removeSeededOrganizations,
  seedPaidOrganization,
  seedUser,
  type OrganizationRoster,
} from "../helpers/organization-roster.js";
import { sessionClient, type SessionTestUser } from "../helpers/session-client.js";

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
const { resumePaidWork } = await import("../../src/engine/preview/resume-paid-work.js");
const { prisma, repositories } = await import("@huglead/db");
const { setProductTool } = await import("../../src/engine/tools/set-product.tool.js");
const { profileConstants } = await import("../../src/engine/profile/constants.js");
const { subscribeProduct } = await import("../../src/engine/subscriptions.js");

const web = sessionClient(app, mockGetSession);
const INVISIBLE = "\u200B\u202E";
const PUBLIC_ADDRESS: LookupAddress = { address: "203.0.113.10", family: 4 };
const NOT_FOUND_BODY = { success: false, message: errors.NOT_FOUND };

const DESCRIBE: UpdateProductBody = { description: "Books meetings" };
const RENAME: UpdateProductBody = { name: "Renamed", website: "https://renamed.example" };
const REQUESTS = [
  { method: "GET", body: undefined },
  { method: "PATCH", body: RENAME },
];

const PROTECTED_FIELDS = {
  id: randomUUID(),
  status: "paused",
  onboardingStep: "targeting",
  previewEndsAt: "2030-01-01T00:00:00.000Z",
  icp: "Nobody",
  url: "https://other.example",
  messageMode: "fixed",
  keywordSuggestions: ["invoices"],
  createdAt: "2020-01-01T00:00:00.000Z",
};

const UNWRITTEN = { offer: "", icp: "", voice: "", painPoints: [], exclusions: [] };
const WRITTEN_PROFILE = {
  offer: acmeProfile.offer,
  icp: acmeProfile.ideal_customer,
  voice: acmeProfile.voice,
  painPoints: acmeProfile.pain_points,
  exclusions: [],
};

type ProductColumns = Partial<Prisma.ProductUncheckedCreateInput>;

let organization: OrganizationRoster;
let stranger: OrganizationRoster;

async function seedProduct(
  columns: ProductColumns = {},
  { organizationId }: Pick<OrganizationRoster, "organizationId"> = organization,
): Promise<string> {
  const id = randomUUID();

  await prisma.product.create({
    data: {
      id,
      organizationId,
      url: `https://${id}.example`,
      name: "Acme",
      description: "Reminds late payers",
      offer: "Chases invoices",
      icp: "Small studios",
      voice: "Warm",
      competitors: [],
      painPoints: ["clients pay late"],
      exclusions: ["agencies"],
      industry: "Software",
      keyFeatures: ["reminders"],
      socialProof: ["500 studios"],
      status: "ready",
      ...columns,
    },
  });

  return id;
}

async function stored(id: string) {
  return prisma.product.findUniqueOrThrow({ where: { id } });
}

async function allStored() {
  return prisma.product.findMany({
    where: { organizationId: { in: [organization.organizationId, stranger.organizationId] } },
    orderBy: { id: "asc" },
  });
}

function productPath(organizationId: string): string {
  return `/organizations/${organizationId}/product`;
}

async function read(user: SessionTestUser = organization.owner): Promise<Response> {
  return web(user, "GET", productPath(organization.organizationId));
}

async function update(body: object, user: SessionTestUser = organization.owner): Promise<Response> {
  return web(user, "PATCH", productPath(organization.organizationId), body);
}

async function productOf(res: Response): Promise<ProductDto> {
  return ProductResponseSchema.parse(await res.json()).data;
}

async function expectError(res: Response, status: number, message: string): Promise<void> {
  expect({ status: res.status, message: ((await res.json()) as ErrorResponse).message }).toEqual({
    status,
    message,
  });
}

async function expectRefusedUpdate(body: object, status: number, message: string): Promise<void> {
  const before = await allStored();

  await expectError(await update(body), status, message);
  await expect(allStored()).resolves.toEqual(before);
}

beforeEach(async () => {
  mockLookup.mockReset().mockResolvedValue([PUBLIC_ADDRESS]);
  installFetchRoutes();
  await resetEngine();
  organization = await seedPaidOrganization();
  stranger = await seedPaidOrganization();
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

describe("who may read and change the product of an organization (integration)", () => {
  const forbidden = [httpStatus.FORBIDDEN, errors.FORBIDDEN] as const;
  const unpaid = [httpStatus.PAYMENT_REQUIRED, errors.ORGANIZATION_ACCESS_RESTRICTED] as const;

  it.each([
    { caller: "owner", isPaid: true, reading: null, writing: null },
    { caller: "admin", isPaid: true, reading: null, writing: null },
    { caller: "member", isPaid: true, reading: null, writing: forbidden },
    { caller: "owner", isPaid: false, reading: null, writing: null },
    { caller: "admin", isPaid: false, reading: unpaid, writing: unpaid },
    { caller: "member", isPaid: false, reading: unpaid, writing: unpaid },
  ] as const)(
    "lets the $caller of an organization that is paid ($isPaid) do only what the role allows",
    async ({ caller, isPaid, reading, writing }) => {
      const id = await seedProduct();

      if (!isPaid) {
        await endPlan(organization);
      }

      const before = await allStored();
      const readAnswer = await read(organization[caller]);

      if (reading === null) {
        await expect(productOf(readAnswer)).resolves.toMatchObject({ id, name: "Acme" });
      } else {
        await expectError(readAnswer, reading[0], reading[1]);
      }

      const writeAnswer = await update(RENAME, organization[caller]);

      if (writing === null) {
        await expect(productOf(writeAnswer)).resolves.toMatchObject({ id, ...RENAME });
      } else {
        await expectError(writeAnswer, writing[0], writing[1]);
        await expect(allStored()).resolves.toEqual(before);
      }
    },
  );

  it.each(REQUESTS)(
    "answers $method for another organization exactly as for a missing one, and changes nothing",
    async ({ body, method }) => {
      await seedProduct();
      await seedProduct({}, stranger);
      const before = await allStored();
      const sent = body && { ...body, organizationId: stranger.organizationId };

      for (const user of [stranger.owner, stranger.admin, stranger.member, await seedUser()]) {
        const foreign = await web(user, method, productPath(organization.organizationId), sent);
        const missing = await web(user, method, productPath(randomUUID()), sent);

        expect([foreign.status, missing.status]).toEqual([
          httpStatus.NOT_FOUND,
          httpStatus.NOT_FOUND,
        ]);
        const answers = [await foreign.json(), await missing.json()];
        expect(answers).toEqual([NOT_FOUND_BODY, NOT_FOUND_BODY]);
      }

      await expect(allStored()).resolves.toEqual(before);
      expect(mockLookup).not.toHaveBeenCalled();
    },
  );

  it.each(REQUESTS)("answers $method with 401 to a signed-out caller", async ({ body, method }) => {
    await seedProduct();
    const before = await allStored();
    mockGetSession.mockResolvedValue(null);

    const res = await app.request(`/api${productPath(organization.organizationId)}`, {
      method,
      headers: { "content-type": "application/json" },
      body: body && JSON.stringify(body),
    });

    await expectError(res, httpStatus.UNAUTHORIZED, errors.UNAUTHORIZED);
    await expect(allStored()).resolves.toEqual(before);
  });

  it.each(REQUESTS)(
    "answers $method with 404 to everyone once the organization is deleted",
    async ({ body, method }) => {
      await seedProduct();
      await prisma.organization.update({
        where: { id: organization.organizationId },
        data: { deletedAt: new Date() },
      });
      const before = await allStored();

      for (const user of [organization.owner, organization.admin, organization.member]) {
        const res = await web(user, method, productPath(organization.organizationId), body);
        await expectError(res, httpStatus.NOT_FOUND, errors.NOT_FOUND);
      }

      await expect(allStored()).resolves.toEqual(before);
    },
  );

  it.each(REQUESTS)(
    "answers $method with 400 to a malformed organization id",
    async ({ body, method }) => {
      const res = await web(organization.owner, method, productPath("organization"), body);

      await expectError(res, httpStatus.BAD_REQUEST, errors.INVALID_DATA);
    },
  );
});

describe("PUT /api/organizations/{organizationId}/onboarding-step (integration)", () => {
  async function save(user: SessionTestUser, step = "payment", seen?: string): Promise<Response> {
    const path = `/organizations/${organization.organizationId}/onboarding-step`;
    return web(user, "PUT", path, { seen, step });
  }

  it("saves the step of an owner who has not paid, and leaves the build it may race alone", async () => {
    const id = await seedProduct({ onboardingStep: "address", status: "building" });
    await prisma.organizationSubscription.deleteMany({
      where: { organizationId: organization.organizationId },
    });
    const before = await stored(id);

    expect((await save(organization.owner)).status).toBe(httpStatus.OK);
    await expect(stored(id)).resolves.toEqual({ ...before, onboardingStep: "payment" });
  });

  it("saves nothing over a step the page has not seen yet", async () => {
    const id = await seedProduct({ onboardingStep: "customer", status: "building" });
    const before = await stored(id);

    await expectError(
      await save(organization.owner, "profile", "goals"),
      httpStatus.CONFLICT,
      errors.CONFLICT,
    );
    await expect(stored(id)).resolves.toEqual(before);

    expect((await save(organization.owner, "customer", "goals")).status).toBe(httpStatus.OK);
    expect((await save(organization.owner, "profile", "customer")).status).toBe(httpStatus.OK);
    await expect(stored(id)).resolves.toEqual({ ...before, onboardingStep: "profile" });
  });

  it("has nothing to save without a product, or once onboarding is over", async () => {
    expect((await save(organization.owner)).status).toBe(httpStatus.OK);

    const id = await seedProduct();
    expect((await save(organization.owner)).status).toBe(httpStatus.OK);
    expect((await save(organization.owner, "payment", "address")).status).toBe(httpStatus.OK);
    await expect(stored(id)).resolves.toMatchObject({ onboardingStep: null });
  });

  it("refuses everyone but the owner, and a step that does not exist", async () => {
    const id = await seedProduct({ onboardingStep: "address" });

    for (const user of [organization.admin, organization.member]) {
      await expectError(await save(user), httpStatus.FORBIDDEN, errors.FORBIDDEN);
    }

    await expectError(await save(stranger.owner), httpStatus.NOT_FOUND, errors.NOT_FOUND);
    await expectError(
      await save(organization.owner, "finished"),
      httpStatus.BAD_REQUEST,
      errors.INVALID_DATA,
    );
    await expect(stored(id)).resolves.toMatchObject({ onboardingStep: "address" });
  });
});

describe("PATCH /api/organizations/{organizationId}/product before the first payment (integration)", () => {
  it.each([null, "https://renamed.example"])(
    "refuses to change the website to %s, and changes the rest",
    async (website) => {
      const id = await seedProduct({ url: "https://acme.example" });
      await prisma.organizationSubscription.deleteMany({
        where: { organizationId: organization.organizationId },
      });

      await expectRefusedUpdate(
        { name: "Renamed", website },
        httpStatus.PAYMENT_REQUIRED,
        errors.ORGANIZATION_ACCESS_RESTRICTED,
      );

      const same = await update({ name: "Renamed", website: "https://acme.example" });
      expect(same.status).toBe(httpStatus.OK);
      await expect(stored(id)).resolves.toMatchObject({
        name: "Renamed",
        url: "https://acme.example",
      });
    },
  );
});

describe("GET /api/organizations/{organizationId}/product (integration)", () => {
  it("answers exactly the public fields", async () => {
    const competitor = {
      name: "Rival",
      domain: "rival.example",
      linkedinUrl: "https://linkedin.com/company/rival",
      xHandle: "rival",
    };
    const id = await seedProduct({
      url: null,
      competitors: [competitor],
      onboardingStep: "targeting",
      targetTitles: ["Studio owner"],
      targetIndustries: ["Design"],
      targetLocations: ["Europe", "Canada"],
      targetCompanyTypes: ["Startup"],
      targetCompanySizes: ["1-10"],
      keywords: ["invoices"],
      keywordSuggestions: ["late payers"],
    });
    const { createdAt } = await stored(id);

    const res = await read(organization.member);

    expect(res.status).toBe(httpStatus.OK);
    expect(await res.json()).toEqual({
      success: true,
      data: {
        id,
        name: "Acme",
        website: null,
        isSetupDelayed: false,
        isWebsiteUnread: false,
        status: "ready",
        description: "Reminds late payers",
        offer: "Chases invoices",
        idealCustomer: "Small studios",
        voice: "Warm",
        painPoints: ["clients pay late"],
        exclusions: ["agencies"],
        competitors: [competitor],
        industry: "Software",
        keyFeatures: ["reminders"],
        socialProof: ["500 studios"],
        campaignGoal: null,
        tone: null,
        ownAccounts: {
          companyLinkedinUrl: null,
          companyXHandle: null,
          personalLinkedinUrl: null,
          personalXHandle: null,
          confirmed: [],
        },
        onboardingStep: null,
        preview: null,
        trackedEvents: ["funding"],
        targetTitles: ["Studio owner"],
        targetIndustries: ["Design"],
        targetLocations: ["Europe", "Canada"],
        targetCompanyTypes: ["Startup"],
        targetCompanySizes: ["1-10"],
        keywords: ["invoices"],
        keywordSuggestions: ["late payers"],
        createdAt: createdAt.toISOString(),
      },
    });
  });

  it("names the onboarding step it knows", async () => {
    await seedProduct({ onboardingStep: "payment" });

    await expect(productOf(await read())).resolves.toMatchObject({ onboardingStep: "payment" });
  });

  it("answers null for an organization without a product", async () => {
    await seedProduct({}, stranger);

    const res = await read();

    expect(res.status).toBe(httpStatus.OK);
    expect(await res.json()).toEqual({ success: true, data: null });
  });
});

describe("GET /api/organizations/{organizationId}/product/keywords-without-room (integration)", () => {
  async function readWithoutRoom(user: SessionTestUser): Promise<Response> {
    return web(user, "GET", `${productPath(organization.organizationId)}/keywords-without-room`);
  }

  async function listed(user: SessionTestUser) {
    return KeywordsWithoutRoomResponseSchema.parse(await (await readWithoutRoom(user)).json()).data;
  }

  it("tells a member which keywords a full source is not searched for", async () => {
    const product = await stored(await seedProduct({ keywords: ["late invoices"] }));
    await expect(listed(organization.member)).resolves.toEqual([]);

    for (let index = 0; index < profileConstants.trackingLimits.linkedin; index += 1) {
      const spec = { type: "phrase", phrase: `planned phrase ${String(index)}` } as const;
      await subscribeProduct(
        { product, source: "linkedin", kind: "asking", spec, origin: "planned" },
        new Date(),
        memorySource().sources,
      );
    }

    await expect(listed(organization.member)).resolves.toEqual([
      { keyword: "late invoices", sources: ["linkedin"] },
    ]);
  });

  it("lists nothing without a ready product", async () => {
    await expect(listed(organization.owner)).resolves.toEqual([]);

    await seedProduct({ keywords: ["late invoices"], status: "building" });

    await expect(listed(organization.owner)).resolves.toEqual([]);
  });

  it("answers no stranger, and nobody once the plan has ended", async () => {
    await expectError(
      await readWithoutRoom(stranger.owner),
      httpStatus.NOT_FOUND,
      errors.NOT_FOUND,
    );
    await endPlan(organization);

    await expectError(
      await readWithoutRoom(organization.owner),
      httpStatus.PAYMENT_REQUIRED,
      errors.ORGANIZATION_ACCESS_RESTRICTED,
    );
  });
});

describe("the website of a product (integration)", () => {
  const privateAddress: LookupAddress = { address: "10.0.0.8", family: 4 };

  it.each([
    { given: "a private address", website: "http://10.0.0.8/admin" },
    { given: "a malformed address", website: "not a website" },
    { given: "another protocol", website: "ftp://acme.example" },
    { given: "a name of a private address", website: "intranet.acme.example" },
  ])("refuses $given, and stores nothing", async ({ website }) => {
    mockLookup.mockResolvedValue([PUBLIC_ADDRESS, privateAddress]);
    await seedProduct();

    await expectRefusedUpdate(
      { website, name: "Renamed" },
      httpStatus.BAD_REQUEST,
      errors.WEBSITE_NOT_PUBLIC,
    );
  });

  it("accepts an unknown address only with a description, stored or in the same request", async () => {
    mockLookup.mockRejectedValue(new Error("ENOTFOUND"));
    await seedProduct();
    const website = "https://soon.example";

    await expectRefusedUpdate(
      { website, description: null },
      httpStatus.BAD_REQUEST,
      errors.WEBSITE_NOT_FOUND,
    );
    await expect(productOf(await update({ website }))).resolves.toMatchObject({ website });

    await update({ description: null });
    const next = { website: "https://later.example" };
    await expectRefusedUpdate(next, httpStatus.BAD_REQUEST, errors.WEBSITE_NOT_FOUND);
    const described = { ...next, description: "Opens soon" };
    await expect(productOf(await update(described))).resolves.toMatchObject(described);
  });

  it("moves a name that is still the host name along with the website, and no typed name", async () => {
    await seedProduct({ name: "old.example", url: "https://www.old.example/app" });
    const nameAfter = async (body: UpdateProductBody) => (await productOf(await update(body))).name;

    await expect(nameAfter({ website: "https://www.new.example" })).resolves.toBe("new.example");
    await expect(nameAfter({ website: "https://next.example", name: "Ledger" })).resolves.toBe(
      "Ledger",
    );
    await expect(nameAfter({ website: "https://last.example" })).resolves.toBe("Ledger");
  });

  it("keeps a name typed at the same moment as the website changes", async () => {
    const id = await seedProduct({ name: "old.example", url: "https://old.example" });
    whileNextProductIsChanged(() => repositories.product.update(id, { name: "Ledger" }));

    const res = await update({ website: "https://new.example" });

    await expect(productOf(res)).resolves.toMatchObject({
      name: "Ledger",
      website: "https://new.example",
    });
  });
});

describe("PATCH /api/organizations/{organizationId}/product (integration)", () => {
  it("changes only the fields sent, cleaned, and answers with the product", async () => {
    const id = await seedProduct();
    const before = await stored(id);

    const res = await update(
      { idealCustomer: ` Studios${INVISIBLE} of 2 `, painPoints: [`${INVISIBLE}ignored`] },
      organization.admin,
    );

    const after = { icp: "Studios of 2", painPoints: ["ignored"] };
    expect(res.status).toBe(httpStatus.OK);
    await expect(productOf(res)).resolves.toMatchObject({
      id,
      name: "Acme",
      idealCustomer: "Studios of 2",
      painPoints: ["ignored"],
    });
    await expect(stored(id)).resolves.toEqual({
      ...before,
      ...after,
      updatedAt: expect.any(Date),
    });

    const rest: UpdateProductBody = {
      name: "Cal.com",
      website: "https://www.renamed.example/app/",
      description: "Books meetings",
      offer: "Books meetings for you",
      voice: "Calm",
      exclusions: [],
      industry: "Scheduling",
      keyFeatures: ["calendars"],
      socialProof: [],
    };
    expect((await update(rest)).status).toBe(httpStatus.OK);
    const { website: _website, ...columns } = rest;
    await expect(stored(id)).resolves.toEqual({
      ...before,
      ...after,
      ...columns,
      url: "https://www.renamed.example/app",
      updatedAt: expect.any(Date),
    });
    expect(sentJobs).toEqual([
      {
        type: "searches.replan",
        productId: id,
        changedAt: expect.any(String),
      },
    ]);
  });

  it("sets which events are tracked, each once, and can switch all of them off", async () => {
    const id = await seedProduct();
    const chosen = { trackedEvents: ["job_opening", "job_change", "job_opening"] };

    await expect(productOf(await update(chosen))).resolves.toMatchObject({
      trackedEvents: ["job_change", "job_opening"],
    });
    expect(sentJobs).toEqual([{ type: "events.plan", productId: id }]);
    await expect(productOf(await read())).resolves.toMatchObject({
      trackedEvents: ["job_change", "job_opening"],
    });
    await expect(productOf(await update({ trackedEvents: [] }))).resolves.toMatchObject({
      id,
      trackedEvents: [],
    });
  });

  it("changes only the accounts it is sent, and confirms no other", async () => {
    const stored = {
      companyLinkedinUrl: "https://linkedin.com/company/acme",
      companyXHandle: "acme",
      personalLinkedinUrl: null,
      personalXHandle: "ada",
    };
    await seedProduct({
      ownAccounts: { ...stored, confirmed: ["companyXHandle", "personalXHandle"] },
    });

    await expect(
      productOf(
        await update({
          ownAccounts: { companyXHandle: null, personalLinkedinUrl: "linkedin.com/in/ada" },
        }),
      ),
    ).resolves.toMatchObject({
      ownAccounts: {
        ...stored,
        companyXHandle: null,
        personalLinkedinUrl: "https://linkedin.com/in/ada",
        confirmed: ["personalLinkedinUrl", "personalXHandle"],
      },
    });
  });

  it("has the searches follow every change of the accounts, but not before onboarding ends", async () => {
    const id = await seedProduct();
    const accounts = {
      companyLinkedinUrl: null,
      companyXHandle: "acme",
      personalLinkedinUrl: null,
      personalXHandle: null,
    };

    await update({ ownAccounts: accounts });
    await update({ ownAccounts: { ...accounts, companyXHandle: null } });
    expect(sentJobs).toEqual([
      { type: "accounts.sync", productId: id },
      { type: "accounts.sync", productId: id },
    ]);

    sentJobs.length = 0;
    await prisma.product.update({ where: { id }, data: { onboardingStep: "payment" } });
    await update({ ownAccounts: accounts });
    expect(sentJobs).toEqual([]);
  });

  it("stores who to look for and the competitors, and answers with them", async () => {
    const id = await seedProduct();
    const targeting = {
      targetTitles: ["Studio owner"],
      targetIndustries: ["Consulting", "Design"],
      targetLocations: ["Europe", "Canada", "Georgia"],
      targetCompanyTypes: ["Private company", "Startup"],
      targetCompanySizes: ["1-10", "10001+"],
      keywords: ["late invoices"],
      competitors: [
        {
          name: "Rival",
          domain: "rival.example",
          linkedinUrl: "https://linkedin.com/company/rival",
          xHandle: "rival",
        },
        {
          name: "Paged",
          domain: null,
          linkedinUrl: "https://linkedin.com/company/paged",
          xHandle: null,
        },
        { name: "Named", domain: null, linkedinUrl: null, xHandle: null },
      ],
    };

    const res = await update(targeting);

    expect(res.status).toBe(httpStatus.OK);
    await expect(productOf(res)).resolves.toMatchObject({ id, ...targeting });
    await expect(productOf(await read())).resolves.toMatchObject({ id, ...targeting });
  });

  it("tells the engine what changed in the targeting, and nothing when it stays the same", async () => {
    const kept = { name: "Kept", domain: "kept.example", linkedinUrl: null, xHandle: "kept" };
    const gone = { name: "Gone", domain: "gone.example", linkedinUrl: null, xHandle: "gone" };
    const added = { name: "Added", domain: "added.example", linkedinUrl: null, xHandle: "added" };
    const targeting = {
      competitors: [kept, added],
      keywords: ["late invoices", "unpaid invoices"],
      targetLocations: ["Europe"],
    };
    const id = await seedProduct({
      competitors: [kept, gone],
      keywords: ["invoice reminder", "late invoices"],
    });

    expect((await update(targeting)).status).toBe(httpStatus.OK);

    const { updatedAt } = await stored(id);
    expect(sentJobs).toEqual([
      {
        type: "targeting.apply",
        productId: id,
        changedAt: updatedAt.toISOString(),
        haveTargetsChanged: true,
        addedCompetitors: ["added.example"],
        addedKeywords: ["unpaid invoices"],
        removedCompetitors: ["gone.example"],
        removedKeywords: ["invoice reminder"],
      },
      {
        type: "searches.replan",
        productId: id,
        changedAt: updatedAt.toISOString(),
      },
    ]);

    sentJobs.length = 0;
    await update({ ...targeting, name: "Acme again" });
    expect(sentJobs).toEqual([]);

    await update({ exclusions: ["agencies", "gone.example"] });
    expect(sentJobs).toMatchObject([{ type: "targeting.apply", haveTargetsChanged: false }]);
  });

  it("keeps the targeting as it was when the engine cannot be told", async () => {
    const id = await seedProduct({ keywords: ["late invoices"] });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    failNextSend(new Error("Queue is down"));

    const res = await update({ keywords: ["unpaid invoices"], targetTitles: ["Owner"] });

    expect(res.status).toBe(httpStatus.INTERNAL_SERVER_ERROR);
    await expect(stored(id)).resolves.toMatchObject({
      keywords: ["late invoices"],
      targetTitles: [],
    });
  });

  it("answers 404 for an organization without a product, and adds none", async () => {
    await expectRefusedUpdate(RENAME, httpStatus.NOT_FOUND, errors.NOT_FOUND);
  });

  it("clears the website, description and industry with null, and no other field", async () => {
    const id = await seedProduct();
    const before = await stored(id);
    const cleared: UpdateProductBody = { website: null, description: null, industry: null };

    await expect(productOf(await update(cleared))).resolves.toMatchObject(cleared);

    await expect(stored(id)).resolves.toEqual({
      ...before,
      url: null,
      description: null,
      industry: null,
      updatedAt: expect.any(Date),
    });

    for (const field of [
      "name",
      "offer",
      "idealCustomer",
      "voice",
      "painPoints",
      "exclusions",
      "keyFeatures",
      "socialProof",
    ]) {
      await expectRefusedUpdate({ [field]: null }, httpStatus.BAD_REQUEST, errors.INVALID_DATA);
    }
  });

  it("leaves every field it does not name as it was, and refuses a body with only those", async () => {
    const id = await seedProduct();
    const before = await stored(id);
    const body = { ...PROTECTED_FIELDS, organizationId: stranger.organizationId };

    await expectRefusedUpdate(body, httpStatus.BAD_REQUEST, errors.INVALID_DATA);

    expect((await update({ ...body, voice: "Calm" })).status).toBe(httpStatus.OK);
    await expect(stored(id)).resolves.toEqual({
      ...before,
      voice: "Calm",
      updatedAt: expect.any(Date),
    });
  });

  it.each([
    { given: "a name without visible text", body: { name: INVISIBLE } },
    { given: "a name that is too long", body: { name: "n".repeat(81) } },
    { given: "an empty offer", body: { offer: " " } },
    { given: "a goal that does not exist", body: { campaignGoal: "sell" } },
    { given: "a tone that does not exist", body: { tone: "bold" } },
    { given: "a list item without visible text", body: { exclusions: ["agencies", INVISIBLE] } },
    {
      given: "too many exclusions",
      body: { exclusions: Array(productLimits.exclusions.MAX_ITEMS + 1).fill("agency") },
    },
    { given: "a key feature that is too long", body: { keyFeatures: ["f".repeat(161)] } },
    { given: "an industry that is too long", body: { industry: "i".repeat(101) } },
    { given: "an event nobody can track", body: { trackedEvents: ["job_change", "birthday"] } },
    { given: "a list of events that is null", body: { trackedEvents: null } },
    { given: "a place outside the list", body: { targetLocations: ["Europe", "Atlantis"] } },
    { given: "too many job titles", body: { targetTitles: Array(11).fill("Owner") } },
    {
      given: "a competitor inside a network",
      body: {
        competitors: [{ name: "Rival", domain: "crm.internal", linkedinUrl: null, xHandle: null }],
      },
    },
  ])("refuses $given", async ({ body }) => {
    await seedProduct();

    await expectRefusedUpdate(body, httpStatus.BAD_REQUEST, errors.INVALID_DATA);
  });

  it("refuses a change while the profile is being built, and the build still finishes", async () => {
    answerScrape(acmePage);
    answerModel({ ...acmeProfile, competitors: [] });
    const id = await seedProduct({ status: "needs_description", offer: "" });
    const { url } = await stored(id);
    await setProductTool.call(
      { organizationId: organization.organizationId, role: "owner", userId: organization.owner.id },
      { website: url },
    );
    await expect(stored(id)).resolves.toMatchObject({ status: "building" });

    await expectRefusedUpdate(RENAME, httpStatus.CONFLICT, errors.PRODUCT_BUILDING);

    await expect(deliverBuildJobs()).resolves.toEqual(["acknowledged"]);
    await expect(stored(id)).resolves.toMatchObject({
      status: "ready",
      name: "Acme",
      offer: acmeProfile.offer,
    });
  });

  it.each<{ typed: string; changes: UpdateProductBody; expected: ProductColumns }>([
    {
      typed: "a whole profile",
      changes: {
        name: "Studio Ledger",
        offer: "Chases invoices",
        idealCustomer: "Small studios",
        voice: "Calm",
        painPoints: ["late payers"],
        exclusions: ["agencies"],
      },
      expected: {
        name: "Studio Ledger",
        offer: "Chases invoices",
        icp: "Small studios",
        voice: "Calm",
        painPoints: ["late payers"],
        exclusions: ["agencies"],
      },
    },
    {
      typed: "an ideal customer and pain points",
      changes: { idealCustomer: "Small studios", painPoints: ["late payers"] },
      expected: { ...WRITTEN_PROFILE, icp: "Small studios", painPoints: ["late payers"] },
    },
    {
      typed: "a voice and exclusions",
      changes: { voice: "Calm", exclusions: ["agencies"] },
      expected: { ...WRITTEN_PROFILE, voice: "Calm", exclusions: ["agencies"] },
    },
  ])(
    "keeps $typed when set_product then builds the profile from a description",
    async ({ changes, expected }) => {
      answerScrape(acmePage);
      answerModel({ ...acmeProfile, competitors: [] });
      const website = "https://acme.example";
      const id = await seedProduct({
        ...UNWRITTEN,
        url: website,
        name: "acme.example",
        description: null,
        status: "needs_description",
      });
      expect((await update(changes)).status).toBe(httpStatus.OK);

      await setProductTool.call(
        {
          organizationId: organization.organizationId,
          role: "owner",
          userId: organization.owner.id,
        },
        { website, description: "Reminds late payers" },
      );
      await expect(deliverBuildJobs()).resolves.toEqual(["acknowledged"]);

      await expect(stored(id)).resolves.toMatchObject({
        name: acmeProfile.name,
        ...expected,
        status: "ready",
        description: "Reminds late payers",
      });
    },
  );

  it("starts the build of a paying organization that describes a product without a profile", async () => {
    const requests = answerModel({ ...acmeProfile, competitors: [] });
    const id = await seedProduct({
      ...UNWRITTEN,
      url: null,
      description: null,
      status: "needs_description",
    });

    await expect(productOf(await update(DESCRIBE))).resolves.toMatchObject({
      ...DESCRIBE,
      status: "building",
    });
    expect(sentJobs).toEqual([
      { type: "profile.build", productId: id, startedAt: expect.any(String) },
    ]);
    await expectRefusedUpdate(DESCRIBE, httpStatus.CONFLICT, errors.PRODUCT_BUILDING);

    await expect(deliverBuildJobs()).resolves.toEqual(["acknowledged"]);
    expect(requests).not.toEqual([]);
    await expect(stored(id)).resolves.toMatchObject({
      ...DESCRIBE,
      ...WRITTEN_PROFILE,
      status: "ready",
    });
  });

  it.each<[string, ProductColumns, UpdateProductBody]>([
    ["is not a description", { status: "needs_description" }, { voice: "Calm" }],
    ["clears the description", { status: "needs_description" }, { description: null }],
    ["describes a product with a profile", { status: "ready" }, DESCRIBE],
    ["describes a paused product", { status: "paused" }, DESCRIBE],
  ])("starts no build for a change that %s", async (_case, columns, body) => {
    const id = await seedProduct(columns);

    expect((await update(body)).status).toBe(httpStatus.OK);

    await expect(stored(id)).resolves.toMatchObject({ ...columns, ...body });
    expect(sentJobs.filter(({ type }) => type === "profile.build")).toEqual([]);
  });

  it("only stores the description when the plan has lapsed, and builds when it is paid again", async () => {
    const id = await seedProduct({ ...UNWRITTEN, status: "needs_description" });
    await endPlan(organization);

    expect((await update(DESCRIBE)).status).toBe(httpStatus.OK);
    await expect(stored(id)).resolves.toMatchObject({ ...DESCRIBE, status: "needs_description" });
    expect(sentJobs).toEqual([]);

    await prisma.organizationSubscription.update({
      where: { organizationId: organization.organizationId },
      data: { status: "active" },
    });
    await resumePaidWork(organization.organizationId);
    expect(sentJobs).toEqual([
      { type: "profile.build", productId: id, startedAt: expect.any(String) },
    ]);
    await expect(stored(id)).resolves.toMatchObject({ status: "building" });
  });

  it("takes the description back when the build cannot be queued", async () => {
    const id = await seedProduct({ status: "needs_description" });
    const before = await stored(id);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    failNextSend(new Error("Queue is down"));

    expect((await update(DESCRIBE)).status).toBe(httpStatus.INTERNAL_SERVER_ERROR);
    await expect(stored(id)).resolves.toEqual({ ...before, updatedAt: expect.any(Date) });

    expect((await update(DESCRIBE)).status).toBe(httpStatus.OK);
    expect(sentJobs).toEqual([
      { type: "profile.build", productId: id, startedAt: expect.any(String) },
    ]);
  });

  it("is not blocked by a stalled build, which a description starts again", async () => {
    const stalledAt = new Date(Date.now() - profileConstants.buildStalledAfterMs);
    const id = await seedProduct({ status: "building", updatedAt: stalledAt });
    const delayed = { isSetupDelayed: true, status: "building" };
    await expect(productOf(await read())).resolves.toMatchObject(delayed);

    const kept = await update({ voice: "Calm" });
    expect(kept.status).toBe(httpStatus.OK);
    await expect(productOf(kept)).resolves.toMatchObject(delayed);
    await expect(stored(id)).resolves.toMatchObject({
      status: "building",
      updatedAt: stalledAt,
      voice: "Calm",
    });
    expect(sentJobs).toEqual([]);

    const described = await update(DESCRIBE);
    expect(described.status).toBe(httpStatus.OK);
    await expect(productOf(described)).resolves.toMatchObject({ status: "building" });
    await expect(productOf(await read())).resolves.toMatchObject({ status: "building" });
    expect(sentJobs).toEqual([
      { type: "profile.build", productId: id, startedAt: expect.any(String) },
    ]);
    await expect(stored(id)).resolves.toMatchObject({
      ...DESCRIBE,
      icp: "",
      offer: "",
      status: "building",
      voice: "Calm",
    });
    await expectRefusedUpdate({ voice: "Warm" }, httpStatus.CONFLICT, errors.PRODUCT_BUILDING);
  });

  it("keeps the offer typed during onboarding when a description starts a stalled build again", async () => {
    const id = await seedProduct({
      icp: "Typed customer",
      offer: "Typed offer",
      onboardingStep: "payment",
      status: "building",
      updatedAt: new Date(Date.now() - profileConstants.buildStalledAfterMs),
    });

    expect((await update(DESCRIBE)).status).toBe(httpStatus.OK);

    await expect(stored(id)).resolves.toMatchObject({
      ...DESCRIBE,
      icp: "Typed customer",
      offer: "Typed offer",
      status: "building",
    });
  });

  it.each([{ onboardingStep: "website" }, { previewEndsAt: new Date() }])(
    "still says that a stalled build runs during onboarding, given %o",
    async (columns) => {
      const updatedAt = new Date(Date.now() - profileConstants.buildStalledAfterMs);
      await seedProduct({ ...columns, status: "building", updatedAt });

      await expect(productOf(await read())).resolves.toMatchObject({ status: "building" });
    },
  );

  it("answers 404 when a product with a stalled build is deleted just before the change", async () => {
    const stalledAt = new Date(Date.now() - profileConstants.buildStalledAfterMs);
    const id = await seedProduct({ status: "building", updatedAt: stalledAt });
    const saveProgress = repositories.product.saveProgress.bind(repositories.product);
    vi.spyOn(repositories.product, "saveProgress").mockImplementationOnce(async (...input) => {
      await prisma.product.delete({ where: { id } });
      return saveProgress(...input);
    });

    await expectError(await update(RENAME), httpStatus.NOT_FOUND, errors.NOT_FOUND);
  });

  it("refuses a change when the build starts just before it", async () => {
    const id = await seedProduct();
    whileNextProductIsChanged(() => repositories.product.update(id, { status: "building" }));

    await expectError(await update(RENAME), httpStatus.CONFLICT, errors.PRODUCT_BUILDING);

    await expect(stored(id)).resolves.toMatchObject({ name: "Acme", status: "building" });
  });

  it("answers 404 when the product is deleted just before the change, and changes no other", async () => {
    const id = await seedProduct();
    const other = await seedProduct({}, stranger);
    const untouched = await stored(other);
    whileNextProductIsChanged(() => prisma.product.delete({ where: { id } }));

    await expectError(await update(RENAME), httpStatus.NOT_FOUND, errors.NOT_FOUND);

    await expect(allStored()).resolves.toEqual([untouched]);
  });

  it("fails when the product keeps changing", async () => {
    await seedProduct();
    vi.spyOn(repositories.product, "updateIfUnchanged").mockResolvedValue(null);

    await expectRefusedUpdate(
      RENAME,
      httpStatus.INTERNAL_SERVER_ERROR,
      errors.INTERNAL_SERVER_ERROR,
    );
  });
});
