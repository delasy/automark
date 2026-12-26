import { type Prisma, prisma, repositories } from "@huglead/db";
import { errors, httpStatus, productLimits } from "@huglead/shared/constants";
import {
  ErrorResponseSchema,
  type ProfileDraftDto,
  ProfileDraftResponseSchema,
  type TargetingDraftDto,
  TargetingDraftResponseSchema,
} from "@huglead/shared/dtos";
import type { LookupAddress } from "node:dns";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import { profileConstants } from "../../src/engine/profile/constants.js";
import { durableObjectCalls, settleBackgroundWork } from "../helpers/cloudflare-workers.js";
import { captureConsoleLines, loggedLines } from "../helpers/console-lines.js";
import {
  acmePage,
  acmeProfile,
  acmeTargets,
  answerModel,
  answerScrape,
  failedOutput,
  modelInput,
  SCRAPE_URL,
} from "../helpers/engine-profile.js";
import { resetEngine } from "../helpers/engine-source.js";
import { installFetchRoutes, routeFetch } from "../helpers/fetch-routes.js";
import {
  endPlan,
  type OrganizationRoster,
  removeSeededOrganizations,
  seedPaidOrganization,
  seedUser,
} from "../helpers/organization-roster.js";
import { costRows } from "../helpers/preview.js";
import { sessionFor, type SessionTestUser } from "../helpers/session-client.js";

type MockLookup = (hostname: string) => Promise<LookupAddress[]>;

const { mockGetSession, mockLookup, mockReportError, mockReportMessage } = vi.hoisted(() => {
  process.env.CONTEXT_DEV_API_KEY = "context-test-key";
  process.env.OPENROUTER_API_KEY = "openrouter-test-key";

  return {
    mockGetSession: vi.fn<() => Promise<unknown>>(),
    mockLookup: vi.fn<MockLookup>(),
    mockReportError: vi.fn(),
    mockReportMessage: vi.fn(),
  };
});

vi.mock("node:dns/promises", () => ({ lookup: mockLookup }));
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

const DESCRIPTION = "Reminds late payers";
const NOT_ALLOWED = { reason: "not_allowed", status: "refused" };
const NOT_READY = { reason: "not_ready", status: "refused" };
const NOT_UNDERSTOOD = { reason: "not_understood", status: "refused" };
const LIMIT_REACHED = { reason: "limit_reached", status: "refused" };
const UNAVAILABLE = { reason: "unavailable", status: "refused" };

const PROFILE_DRAFT = {
  description: acmeProfile.description,
  fromWebsite: true,
  industry: acmeProfile.industry,
  keyFeatures: acmeProfile.key_features,
  socialProof: acmeProfile.social_proof,
};
const TARGETING_DRAFT = {
  targetTitles: acmeTargets.titles,
  targetIndustries: ["Design"],
  targetLocations: ["Europe", "Germany"],
  targetCompanyTypes: ["Private company"],
  targetCompanySizes: ["1-10", "11-50"],
};

const SystemMessageSchema = z.object({
  messages: z.tuple([z.object({ content: z.string() }), z.unknown()]),
});

const ModelLimitsSchema = z.object({
  max_tokens: z.number(),
  provider: z.object({ max_price: z.object({}) }),
});

interface Asker extends Pick<OrganizationRoster, "organizationId"> {
  user: SessionTestUser | null;
}

let addressCount = 0;
let ipAddress: string;
let organization: OrganizationRoster;
let owner: Asker;
let productId: string;

async function post({ organizationId, user }: Asker, path: string, body?: object) {
  mockGetSession.mockResolvedValue(user === null ? null : sessionFor(user));

  return app.request(`/api/organizations/${organizationId}/product/${path}`, {
    method: "POST",
    headers: { "cf-connecting-ip": ipAddress, "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function sendProfile(asker: Asker, description: string | null = DESCRIPTION) {
  return post(asker, "profile-draft", { description });
}

async function sendTargeting(asker: Asker) {
  return post(asker, "targeting-draft");
}

async function draftProfile(
  description: string | null = DESCRIPTION,
  asker = owner,
): Promise<ProfileDraftDto> {
  const res = await sendProfile(asker, description);
  expect(res.status).toBe(httpStatus.OK);
  return ProfileDraftResponseSchema.parse(await res.json()).data;
}

async function draftTargeting(asker = owner): Promise<TargetingDraftDto> {
  const res = await sendTargeting(asker);
  expect(res.status).toBe(httpStatus.OK);
  return TargetingDraftResponseSchema.parse(await res.json()).data;
}

async function seedProductOf(organizationId: string): Promise<string> {
  const { id } = await prisma.product.create({
    data: {
      organizationId,
      url: "https://acme.example",
      name: "Acme",
      offer: "Chases invoices",
      icp: "Small studios",
      competitors: [],
      painPoints: ["clients pay late"],
      exclusions: [],
      status: "ready",
    },
  });

  return id;
}

async function seedAnotherOwner(): Promise<Asker> {
  const { organizationId, owner: user } = await seedPaidOrganization();
  await seedProductOf(organizationId);
  return { organizationId, user };
}

async function changeProduct(data: Prisma.ProductUncheckedUpdateInput): Promise<void> {
  await prisma.product.update({ where: { id: productId }, data });
}

async function stored() {
  return repositories.product.findById(productId);
}

async function systemMessage(request: Request | undefined): Promise<string> {
  return SystemMessageSchema.parse(await request?.json()).messages[0].content;
}

async function withKey(
  name: "CONTEXT_DEV_API_KEY" | "OPENROUTER_API_KEY",
  key: string | undefined,
  work: () => Promise<void>,
): Promise<void> {
  const { [name]: usual } = env;
  env[name] = key;

  try {
    await work();
  } finally {
    env[name] = usual;
  }
}

function countCalls(): number {
  return durableObjectCalls.filter(({ namespace }) => namespace === "RATE_LIMITER").length;
}

function reportedErrors(): string {
  return mockReportError.mock.calls.map(([err]) => String(err)).join("\n");
}

beforeEach(async () => {
  addressCount += 1;
  ipAddress = `198.51.100.${String(addressCount)}`;
  mockLookup.mockReset().mockResolvedValue([{ address: "203.0.113.10", family: 4 }]);
  mockReportError.mockReset();
  mockReportMessage.mockReset();
  installFetchRoutes();
  await resetEngine();
  organization = await seedPaidOrganization();
  productId = await seedProductOf(organization.organizationId);
  owner = { organizationId: organization.organizationId, user: organization.owner };
  durableObjectCalls.length = 0;
});

afterEach(async () => {
  await settleBackgroundWork();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await removeSeededOrganizations();
});

afterAll(async () => {
  await resetEngine();
  await prisma.$disconnect();
});

describe("POST /api/organizations/{organizationId}/product/profile-draft (integration)", () => {
  it("writes a profile from the website and what the form holds, and stores nothing", async () => {
    const before = await stored();
    const scrapes = answerScrape(acmePage);
    const model = answerModel(acmeProfile);

    await expect(draftProfile("Typed but not saved")).resolves.toEqual({
      draft: PROFILE_DRAFT,
      status: "written",
    });

    await expect(stored()).resolves.toEqual(before);
    expect(scrapes).toHaveLength(1);
    expect(model).toHaveLength(1);
    await expect(modelInput(model[0]?.clone())).resolves.toMatchObject({
      description: "Typed but not saved",
      page_text: expect.stringContaining("small studios"),
      website: "https://acme.example",
    });
    expect(ModelLimitsSchema.parse(await model[0]?.json()).max_tokens).toBe(6000);
    await expect(costRows(productId)).resolves.toMatchObject([
      { operation: "profile.scrape" },
      { operation: "profile.write" },
    ]);
  });

  it("lets the website win over the typed description, and sends nothing else that is stored", async () => {
    await changeProduct({
      description: "Did the books by hand",
      industry: "Finance",
      keyFeatures: ["Paper ledgers"],
      socialProof: ["12 studios"],
      url: "https://new.example",
    });
    answerScrape(acmePage);
    const model = answerModel(acmeProfile);

    await expect(draftProfile()).resolves.toMatchObject({ status: "written" });

    await expect(modelInput(model[0]?.clone())).resolves.toEqual({
      description: DESCRIPTION,
      founder_details: null,
      page_text: expect.stringContaining("small studios"),
      website: "https://new.example",
    });
    await expect(systemMessage(model[0])).resolves.toContain(`"page_text" wins over "description"`);
  });

  it("starts from the website alone while the form holds no description", async () => {
    await changeProduct({ description: "Saved, but cleared in the form" });
    answerScrape(acmePage);
    const model = answerModel(acmeProfile);

    await expect(draftProfile(null)).resolves.toMatchObject({ status: "written" });
    await expect(modelInput(model[0])).resolves.toMatchObject({
      description: null,
      founder_details: null,
    });
  });

  it("writes from the description alone when the website cannot be read, or there is none", async () => {
    const model = answerModel(acmeProfile);
    routeFetch(SCRAPE_URL, async () => new Response(null, { status: httpStatus.BAD_GATEWAY }));

    const fromDescription = { draft: { fromWebsite: false }, status: "written" };

    await expect(draftProfile()).resolves.toMatchObject(fromDescription);

    await changeProduct({ url: null });
    await expect(draftProfile()).resolves.toMatchObject(fromDescription);
    const inputs = await Promise.all(model.map(async (request) => modelInput(request.clone())));
    expect(inputs).toMatchObject([
      { description: DESCRIPTION, founder_details: null, page_text: null },
      { description: DESCRIPTION, founder_details: null, page_text: null, website: null },
    ]);
    await expect(systemMessage(model[0])).resolves.not.toContain(`"page_text" wins`);
  });

  it("does not guess when the website has no text and nothing is described", async () => {
    answerScrape(failedOutput("EMPTY_PAGE"));
    const model = answerModel(acmeProfile);

    await expect(draftProfile(null)).resolves.toEqual(NOT_UNDERSTOOD);
    expect(model).toEqual([]);
  });

  it.each([httpStatus.UNAUTHORIZED, httpStatus.PAYMENT_REQUIRED])(
    "does not blame the website when the reader answers %i and nothing is described",
    async (status) => {
      routeFetch(SCRAPE_URL, async () => new Response(null, { status }));
      const model = answerModel(acmeProfile);

      await expect(draftProfile(null)).resolves.toEqual(UNAVAILABLE);
      expect(model).toEqual([]);
      expect(reportedErrors()).toContain(`HTTP ${String(status)}`);

      await expect(draftProfile()).resolves.toMatchObject({ status: "written" });
    },
  );

  it("does not blame the website when its reader has no key and nothing is described", async () => {
    const model = answerModel(acmeProfile);

    await withKey("CONTEXT_DEV_API_KEY", undefined, async () => {
      await expect(draftProfile(null)).resolves.toEqual(UNAVAILABLE);
      expect(model).toEqual([]);
      expect(countCalls()).toBe(0);

      await expect(draftProfile()).resolves.toMatchObject({ status: "written" });
    });

    await settleBackgroundWork();
    expect(mockReportMessage).toHaveBeenCalledExactlyOnceWith(expect.any(String), "warning", {
      extra: { missing: ["CONTEXT_DEV_API_KEY"] },
    });
  });

  it.each([
    ["no key", undefined],
    ["a key that does not fit in a header", "openrouter-test-key\nrest"],
  ])("reads no website for a model with %s", async (_case, key) => {
    const scrapes = answerScrape(acmePage);

    await withKey("OPENROUTER_API_KEY", key, async () => {
      await expect(draftProfile()).resolves.toEqual(UNAVAILABLE);
    });

    expect(scrapes).toEqual([]);
    expect(countCalls()).toBe(0);
  });

  it.each([
    ["says it did not understand", { understood: false }],
    ["writes no description", { description: " " }],
  ])("is not understood when the model %s", async (_case, answer) => {
    answerScrape(acmePage);
    answerModel({ ...acmeProfile, ...answer });

    await expect(draftProfile()).resolves.toEqual(NOT_UNDERSTOOD);
  });

  it("has nothing to write from without a website and a description", async () => {
    await changeProduct({ url: null });
    const model = answerModel(acmeProfile);

    await expect(draftProfile(null)).resolves.toEqual(NOT_READY);
    expect(model).toEqual([]);
    expect(countCalls()).toBe(0);
  });

  it("refuses a description that could not be saved either", async () => {
    const res = await sendProfile(owner, "x".repeat(productLimits.description.MAX_LENGTH + 1));

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
    expect(durableObjectCalls).toEqual([]);
  });

  it("gives up on a website that hangs after 20 seconds when there is nothing else", async () => {
    const timeout = new DOMException("Timed out", "TimeoutError");
    routeFetch(SCRAPE_URL, async () => Promise.reject(timeout));

    await expect(draftProfile(null)).resolves.toEqual(UNAVAILABLE);
    expect(reportedErrors()).toContain("did not answer within 20 seconds");
  });
});

describe("POST /api/organizations/{organizationId}/product/targeting-draft (integration)", () => {
  it("writes whom to look for as if nobody was chosen, and stores nothing", async () => {
    await changeProduct({ targetLocations: ["Japan"], targetTitles: ["Bookkeeper"] });
    const before = await stored();
    const model = answerModel({});

    await expect(draftTargeting()).resolves.toEqual({ draft: TARGETING_DRAFT, status: "written" });

    await expect(stored()).resolves.toEqual(before);
    expect(model).toHaveLength(1);
    await expect(modelInput(model[0]?.clone())).resolves.toMatchObject({
      ideal_customer: "Small studios",
      offer: "Chases invoices",
    });
    ModelLimitsSchema.parse(await model[0]?.json());
    await expect(costRows(productId)).resolves.toMatchObject([{ operation: "profile.targets" }]);
  });

  it("is not understood when the model names no job title", async () => {
    answerModel({}, {}, { targets: { ...acmeTargets, titles: [" "] } });

    await expect(draftTargeting()).resolves.toEqual(NOT_UNDERSTOOD);
  });

  it("has nothing to write from while the product is not described", async () => {
    await changeProduct({ icp: "", offer: "", status: "needs_description" });
    const model = answerModel({});

    await expect(draftTargeting()).resolves.toEqual(NOT_READY);
    expect(model).toEqual([]);
    expect(countCalls()).toBe(0);
  });
});

describe.each([
  {
    draft: async (asker?: Asker) => draftProfile(DESCRIPTION, asker),
    name: "a profile draft",
    send: sendProfile,
  },
  {
    draft: async (asker?: Asker) => draftTargeting(asker),
    name: "a targeting draft",
    send: sendTargeting,
  },
])("who may ask for $name, and how often (integration)", ({ draft, send }) => {
  let model: Request[];

  beforeEach(() => {
    answerScrape(acmePage);
    model = answerModel(acmeProfile);
  });

  async function expectNothingSpent(): Promise<void> {
    expect(model).toEqual([]);
    expect(durableObjectCalls).toEqual([]);
    await expect(costRows(productId)).resolves.toEqual([]);
  }

  async function expectError(user: SessionTestUser | null, status: number, message: string) {
    const res = await send({ organizationId: organization.organizationId, user });
    expect(res.status).toBe(status);
    expect(ErrorResponseSchema.parse(await res.json()).message).toBe(message);
  }

  it("waits while the product is being built", async () => {
    await changeProduct({ status: "building" });

    await expect(draft()).resolves.toEqual(NOT_READY);
    await expectNothingSpent();
  });

  it("writes again once a build has stalled", async () => {
    const updatedAt = new Date(Date.now() - profileConstants.buildStalledAfterMs);
    await changeProduct({ status: "building", updatedAt });

    await expect(draft()).resolves.toMatchObject({ status: "written" });
  });

  it("writes five a day for one person, and twenty for one network", async () => {
    for (let count = 0; count < 5; count += 1) {
      await expect(draft()).resolves.toMatchObject({ status: "written" });
    }

    await expect(draft()).resolves.toEqual(LIMIT_REACHED);
    expect(model).toHaveLength(5);

    for (const other of [
      await seedAnotherOwner(),
      await seedAnotherOwner(),
      await seedAnotherOwner(),
    ]) {
      for (let count = 0; count < 5; count += 1) {
        await expect(draft(other)).resolves.toMatchObject({ status: "written" });
      }
    }

    await expect(draft(await seedAnotherOwner())).resolves.toEqual(LIMIT_REACHED);
    expect(model).toHaveLength(20);
  });

  it("is unavailable when the model does not answer within 40 seconds, and says so once", async () => {
    const timeout = new DOMException("Timed out", "TimeoutError");
    const hangs = async () => Promise.reject(timeout);
    model = answerModel(hangs, {}, { targets: hangs });
    let answer: unknown;

    const lines = await captureConsoleLines(async () => {
      answer = await draft();
    });

    expect(answer).toEqual(UNAVAILABLE);
    expect(model).toHaveLength(1);
    expect(loggedLines(lines, "request")).toMatchObject([
      { refusal: "unavailable", status: httpStatus.OK },
    ]);
    expect(mockReportError).toHaveBeenCalledTimes(1);
    expect(reportedErrors()).toContain("did not answer within 40 seconds");
  });

  it("is unavailable without a key, and costs no place", async () => {
    await withKey("OPENROUTER_API_KEY", undefined, async () => {
      for (let count = 0; count < 6; count += 1) {
        await expect(draft()).resolves.toEqual(UNAVAILABLE);
      }
    });

    await settleBackgroundWork();
    expect(mockReportMessage).toHaveBeenCalledTimes(1);
    await expect(draft()).resolves.toMatchObject({ status: "written" });
  });

  it("lets an admin in, but no member, stranger or guest", async () => {
    const { admin, member, organizationId } = organization;

    await expectError(null, httpStatus.UNAUTHORIZED, errors.UNAUTHORIZED);
    await expectError(await seedUser(), httpStatus.NOT_FOUND, errors.NOT_FOUND);
    await expectError(member, httpStatus.FORBIDDEN, errors.FORBIDDEN);
    await expectNothingSpent();

    await expect(draft({ organizationId, user: admin })).resolves.toMatchObject({
      status: "written",
    });
  });

  it("refuses everyone after the plan lapsed", async () => {
    await endPlan(organization);

    await expect(draft()).resolves.toEqual(NOT_ALLOWED);
    await expectError(
      organization.admin,
      httpStatus.PAYMENT_REQUIRED,
      errors.ORGANIZATION_ACCESS_RESTRICTED,
    );
    await expectNothingSpent();
  });

  it("refuses everyone before the first payment, also during onboarding", async () => {
    await prisma.organizationSubscription.deleteMany({
      where: { organizationId: organization.organizationId },
    });

    for (const onboardingStep of ["profile", null]) {
      await changeProduct({ onboardingStep });
      await expect(draft()).resolves.toEqual(NOT_ALLOWED);
    }

    await expectError(
      organization.admin,
      httpStatus.PAYMENT_REQUIRED,
      errors.ORGANIZATION_ACCESS_RESTRICTED,
    );
    await expectNothingSpent();
  });

  it("refuses an organization without a product", async () => {
    await prisma.product.delete({ where: { id: productId } });

    await expect(draft()).resolves.toEqual(NOT_ALLOWED);
    expect(model).toEqual([]);
  });
});
