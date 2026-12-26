import type { Prisma, Product } from "@huglead/db";
import { errors, httpStatus, time } from "@huglead/shared/constants";
import {
  LeadListResponseSchema,
  OrganizationProductResponseSchema,
  SetupRetryResponseSchema,
  type SetupRetryDto,
} from "@huglead/shared/dtos";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { failNextSend, jobDelays, sentJobs } from "../helpers/cloudflare-workers.js";
import { seedLead } from "../helpers/engine-leads.js";
import {
  acmePage,
  acmePlan,
  acmeProfile,
  answerBrands,
  answerModel,
  answerScrape,
  deliverBuildJobs,
  deliverJobs,
  failedOutput,
  questionsIn,
  vendorFailure,
} from "../helpers/engine-profile.js";
import { memorySource, resetEngine } from "../helpers/engine-source.js";
import { installFetchRoutes } from "../helpers/fetch-routes.js";
import {
  endPlan,
  removeSeededOrganizations,
  seedPaidOrganization,
  type OrganizationRoster,
} from "../helpers/organization-roster.js";
import { sessionClient, type SessionTestUser } from "../helpers/session-client.js";

const { mockGetSession, mockReportError, mockReportMessage } = vi.hoisted(() => {
  process.env.CONTEXT_DEV_API_KEY = "context-test-key";
  process.env.OPENROUTER_API_KEY = "openrouter-test-key";

  return {
    mockGetSession: vi.fn<() => Promise<unknown>>(),
    mockReportError: vi.fn(),
    mockReportMessage: vi.fn(),
  };
});

vi.mock("node:dns/promises", () => ({
  lookup: async () => [{ address: "203.0.113.10", family: 4 }],
}));
vi.mock("../../src/lib/auth.js", () => ({
  auth: {
    api: { getSession: async () => ({ headers: new Headers(), response: await mockGetSession() }) },
    handler: vi.fn(),
  },
}));
vi.mock("../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/error-reporting.js")>()),
  reportError: mockReportError,
  reportMessage: mockReportMessage,
}));

const { app } = await import("../../src/app.js");
const { prisma, repositories } = await import("@huglead/db");
const { buildProfileJob } = await import("../../src/engine/jobs/build-profile.job.js");
const { previewConstants } = await import("../../src/engine/preview/constants.js");
const { finishPaidOnboardings, resumePaidWork } =
  await import("../../src/engine/preview/resume-paid-work.js");
const { profileConstants } = await import("../../src/engine/profile/constants.js");
const { draftProfile } = await import("../../src/engine/profile/draft-profile.js");
const { getProductTool } = await import("../../src/engine/tools/get-product.tool.js");
const { getStarted } = await import("../../src/engine/tools/get-started.tool.js");
const { listLeadsTool } = await import("../../src/engine/tools/list-leads.tool.js");

const web = sessionClient(app, mockGetSession);
const RESTARTS = previewConstants.paidBuildRestarts.count;
const NO_BALANCE = Response.json(
  { error: { code: 402, metadata: { reason: "weight_exceeds_budget" } } },
  { status: httpStatus.PAYMENT_REQUIRED },
);
const BAD_REQUEST = Response.json({}, { status: httpStatus.BAD_REQUEST });

let organization: OrganizationRoster;

async function seedPaidSetup(
  columns: Partial<Prisma.ProductUncheckedCreateInput> = {},
): Promise<Product> {
  const { id } = await prisma.product.create({
    data: {
      organizationId: organization.organizationId,
      url: "https://acme.example",
      name: "Acme",
      offer: "Reminds late payers",
      icp: "Owners of small design studios",
      status: "ready",
      onboardingStep: "payment",
      competitors: [],
      painPoints: [],
      exclusions: [],
      ...columns,
    },
  });

  return stored(id);
}

async function stored(id: string): Promise<Product> {
  const product = await repositories.product.findById(id);

  if (product === null) {
    throw new Error("The product is gone");
  }

  return product;
}

async function deliverBuild(): Promise<unknown[]> {
  return deliverBuildJobs({
    "profile.build": async () => (message) => buildProfileJob(message, memorySource().sources),
  });
}

function wait(ms: number): void {
  vi.setSystemTime(Date.now() + ms);
}

async function tick(): Promise<number> {
  wait(profileConstants.buildStalledAfterMs + time.ONE_SECOND);
  await finishPaidOnboardings();
  const started = sentJobs.filter(({ type }) => type === "profile.build").length;
  await deliverBuild();

  return started;
}

async function refuseSetup(columns = {}): Promise<Product> {
  const { id } = await seedPaidSetup(columns);
  answerModel(NO_BALANCE, NO_BALANCE);
  await resumePaidWork(organization.organizationId);
  await deliverBuild();

  return stored(id);
}

function retryPath(): string {
  return `/organizations/${organization.organizationId}/product/setup-retry`;
}

async function retry(
  user: SessionTestUser = organization.owner,
): Promise<SetupRetryDto["status"] | number> {
  const res = await web(user, "POST", retryPath());

  return res.status === httpStatus.OK
    ? SetupRetryResponseSchema.parse(await res.json()).data.status
    : res.status;
}

function caller() {
  return {
    organizationId: organization.organizationId,
    role: "owner",
    userId: organization.owner.id,
  } as const;
}

async function isWebsiteUnread(): Promise<boolean | undefined> {
  const path = `/organizations/${organization.organizationId}/product`;
  const response = await web(organization.owner, "GET", path);

  return OrganizationProductResponseSchema.parse(await response.json()).data?.isWebsiteUnread;
}

async function shownStates(user: SessionTestUser = organization.owner) {
  const path = `/organizations/${organization.organizationId}`;
  const product = await web(user, "GET", `${path}/product`);
  const leads = await web(user, "GET", `${path}/leads`);
  const { activity, setupIssue } = LeadListResponseSchema.parse(await leads.json()).data;

  return {
    leads: { activity, setupIssue },
    product: OrganizationProductResponseSchema.parse(await product.json()).data?.isSetupDelayed,
  };
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  mockReportError.mockReset();
  mockReportMessage.mockReset();
  installFetchRoutes();
  await resetEngine();
  organization = await seedPaidOrganization();
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await removeSeededOrganizations();
});

afterAll(async () => {
  await resetEngine();
  await prisma.$disconnect();
});

describe("a paid setup whose provider account is empty, on D1 (integration)", () => {
  it("goes on trying past the daily restarts, and finishes once there is money", async () => {
    const { id } = await refuseSetup();

    for (let round = 0; round < RESTARTS + 2; round += 1) {
      await expect(tick()).resolves.toBe(1);
    }

    await expect(stored(id)).resolves.toMatchObject({ status: "building" });

    answerModel(acmeProfile, acmePlan);
    await expect(tick()).resolves.toBe(1);

    await expect(stored(id)).resolves.toMatchObject({ onboardingStep: null, status: "ready" });
  });

  it("starts again only ten minutes after the try that was refused", async () => {
    await refuseSetup();

    wait(profileConstants.buildStalledAfterMs - time.ONE_MINUTE);
    await finishPaidOnboardings();

    expect(sentJobs).toEqual([]);
  });

  it("asks for money once per provider in six hours, at the level of an error", async () => {
    await refuseSetup();
    await tick();
    await tick();

    expect(mockReportError).not.toHaveBeenCalled();
    expect(mockReportMessage).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(/Add money to the openrouter account/u),
      "error",
      {
        extra: {
          code: "402 weight_exceeds_budget",
          provider: "openrouter",
          status: httpStatus.PAYMENT_REQUIRED,
        },
      },
    );

    wait(6 * time.ONE_HOUR);
    await tick();
    expect(mockReportMessage).toHaveBeenCalledTimes(2);
  });

  it("looks a competitor without pages up again three times a day at most", async () => {
    const brands = answerBrands({});
    await refuseSetup({
      competitors: [{ name: "Rival", domain: "rival.example", linkedinUrl: null, xHandle: null }],
    });

    for (let tries = 0; tries < 4; tries += 1) {
      answerModel(acmeProfile, NO_BALANCE);
      await tick();
    }

    expect(brands).toEqual(["rival.example", "rival.example", "rival.example"]);
  });

  it("buys the page text and the competitors' pages once", async () => {
    const pages = answerScrape(acmePage);
    const brands = answerBrands({ "rival.example": { x: "https://x.com/rival" } });
    const { id } = await refuseSetup({
      competitors: [{ name: "Rival", domain: "rival.example", linkedinUrl: null, xHandle: null }],
      offer: "",
    });
    await tick();
    expect(pages).toHaveLength(1);
    expect(brands).toEqual([]);

    answerModel(acmeProfile, NO_BALANCE);
    await tick();
    const lookups = brands.filter((domain) => domain === "rival.example");
    expect(lookups).toHaveLength(1);

    const requests = answerModel(acmeProfile, acmePlan);
    await tick();

    await expect(questionsIn(requests)).resolves.toEqual(["search_plan"]);
    expect(pages).toHaveLength(1);
    expect(brands.filter((domain) => domain === "rival.example")).toEqual(lookups);
    await expect(stored(id)).resolves.toMatchObject({ onboardingStep: null, status: "ready" });
  });

  it("sends the preview's leads to be written before the plan, and only once", async () => {
    const product = await seedPaidSetup();
    const { id: waiting } = await seedLead(product, { lead: { status: "new" } });
    const { id: hidden } = await seedLead(product, { lead: { status: "hidden" } });
    answerModel(acmeProfile, NO_BALANCE);

    await resumePaidWork(organization.organizationId);
    await deliverBuild();

    const enriched = sentJobs.map((job) => (job.type === "lead.enrich" ? job.leadId : job.type));
    expect(enriched.toSorted()).toEqual([waiting, hidden].toSorted());

    sentJobs.length = 0;
    await tick();
    expect(sentJobs).toEqual([]);
  });

  it("sends the preview's leads with the next try when the queue did not take them", async () => {
    const product = await seedPaidSetup();
    const { id: leadId } = await seedLead(product, { lead: { status: "new" } });
    answerModel(acmeProfile, acmePlan);
    await resumePaidWork(organization.organizationId);
    failNextSend(new Error("queue unavailable"));
    await deliverBuild();
    expect(sentJobs).toEqual([]);

    await tick();

    expect(sentJobs).toContainEqual({ type: "lead.enrich", leadId });
  });

  it("sends a refused step after setup again in fifteen minutes, once", async () => {
    const { id: productId } = await seedPaidSetup({ onboardingStep: null });
    const job = { type: "events.plan", productId } as const;
    const changedAt = new Date().toISOString();
    const replan = { type: "searches.replan", productId, changedAt } as const;
    const refuse = async () => {
      const { VendorError } = await import("../../src/engine/vendor-error.js");
      throw new VendorError("refused", {
        provider: "openrouter",
        retryable: false,
        status: httpStatus.PAYMENT_REQUIRED,
      });
    };
    const handlers = {
      "events.plan": async () => refuse,
      "lead.enrich": async () => refuse,
      "searches.replan": async () => refuse,
    };

    await expect(
      deliverJobs([job, job, replan, { type: "lead.enrich", leadId: productId }], handlers),
    ).resolves.toEqual(Array.from({ length: 4 }, () => "acknowledged"));

    const later = time.FIFTEEN_MINUTES / time.ONE_SECOND;
    expect(sentJobs).toHaveLength(2);
    expect(sentJobs).toEqual(expect.arrayContaining([job, replan]));
    expect(sentJobs.map((sent) => jobDelays.get(sent))).toEqual([later, later]);
  });

  it("lets a build that a newer one replaced say nothing about the newer one", async () => {
    const { id } = await seedPaidSetup();
    answerModel(acmeProfile, async () => {
      await prisma.product.update({
        where: { id },
        data: { updatedAt: new Date(Date.now() + time.ONE_SECOND) },
      });
      return NO_BALANCE;
    });
    await resumePaidWork(organization.organizationId);
    await deliverBuild();

    await expect(shownStates()).resolves.toMatchObject({ product: false });
  });
});

describe("a paid setup that fails for another reason, on D1 (integration)", () => {
  it("is started again three times a day, and no more", async () => {
    await seedPaidSetup();
    answerModel(acmeProfile, BAD_REQUEST);
    await resumePaidWork(organization.organizationId);
    await deliverBuild();
    const started: number[] = [];

    for (let round = 0; round < RESTARTS + 2; round += 1) {
      started.push(await tick());
    }

    expect(started).toEqual([1, 1, 1, 0, 0]);
  });
});

describe("what the founder sees and can do while setup is delayed (integration)", () => {
  const DELAYED = {
    leads: { activity: "reading_website", setupIssue: "delayed" },
    product: true,
  };
  const RUNNING = {
    leads: { activity: "reading_website", setupIssue: null },
    product: false,
  };

  it("says that setup is delayed from the refusal until it is finished", async () => {
    await seedPaidSetup();
    answerModel(acmeProfile, NO_BALANCE);
    await resumePaidWork(organization.organizationId);
    await expect(shownStates()).resolves.toEqual(RUNNING);

    await deliverBuild();
    await expect(shownStates(organization.member)).resolves.toEqual(DELAYED);

    answerModel(acmeProfile, acmePlan);
    await expect(retry()).resolves.toBe("started");
    await expect(shownStates()).resolves.toEqual(DELAYED);

    await deliverBuild();
    await expect(shownStates()).resolves.toMatchObject({
      leads: { setupIssue: null },
      product: false,
    });
  });

  it("says so for a build that has been silent for ten minutes, also while it runs again", async () => {
    const updatedAt = new Date(Date.now() - profileConstants.buildStalledAfterMs - time.ONE_SECOND);
    await seedPaidSetup({ status: "building", updatedAt });

    await expect(shownStates()).resolves.toEqual(DELAYED);
    await finishPaidOnboardings();

    expect(sentJobs).toHaveLength(1);
    await expect(shownStates()).resolves.toEqual(DELAYED);
  });

  it.each([
    { cause: "money", onboardingStep: "payment", scrapeStatus: httpStatus.PAYMENT_REQUIRED },
    { cause: "a refused key", onboardingStep: null, scrapeStatus: httpStatus.UNAUTHORIZED },
    { cause: "a missing right", onboardingStep: null, scrapeStatus: httpStatus.FORBIDDEN },
  ])(
    "does not blame the website when the reader refuses for $cause, and goes on by itself",
    async ({ onboardingStep, scrapeStatus }) => {
      const { id: productId } = await seedPaidSetup({
        offer: "",
        onboardingStep,
        status: "building",
      });
      answerScrape(vendorFailure(scrapeStatus, "REFUSED"));
      sentJobs.push({ type: "profile.build", productId });

      await expect(deliverBuild()).resolves.toEqual(["acknowledged"]);
      await expect(shownStates()).resolves.toEqual(DELAYED);

      answerScrape(acmePage);
      answerBrands({});
      answerModel(acmeProfile, acmePlan);
      await tick();
      await expect(stored(productId)).resolves.toMatchObject({
        onboardingStep: null,
        status: "ready",
      });
    },
  );

  it.each([
    {
      answer: vendorFailure(httpStatus.BAD_REQUEST, "WEBSITE_ACCESS_ERROR"),
      cause: "cannot be read",
      setupIssue: "unreadable_website",
      told: /could not read the website/u,
    },
    {
      answer: acmePage,
      cause: "says too little",
      setupIssue: null,
      told: /does not know enough/u,
    },
  ])(
    "asks for a description when the website $cause, says why, and starts once it is there",
    async ({ answer, setupIssue, told }) => {
      answerScrape(vendorFailure(httpStatus.PAYMENT_REQUIRED, "USAGE_EXCEEDED"));
      const { id } = await seedPaidSetup({ offer: "" });
      await resumePaidWork(organization.organizationId);
      await deliverBuild();
      await expect(shownStates()).resolves.toEqual(DELAYED);

      answerScrape(answer);
      answerBrands({});
      answerModel({ ...acmeProfile, understood: false }, acmePlan);
      await tick();

      await expect(shownStates()).resolves.toEqual({
        leads: { activity: "needs_description", setupIssue },
        product: false,
      });
      await expect(isWebsiteUnread()).resolves.toBe(setupIssue !== null);
      await expect(getProductTool.call(caller(), {})).resolves.toMatchObject({
        status: "needs_description",
        next_step: expect.stringMatching(told),
      });

      for (const tool of [getStarted, listLeadsTool]) {
        await expect(tool.call(caller(), {})).resolves.toMatchObject({
          next_step: expect.stringMatching(told),
        });
      }

      answerModel(acmeProfile, acmePlan);

      for (const [page, isUnread] of [
        [acmePage, false],
        [failedOutput("REQUEST_TIMEOUT"), true],
      ] as const) {
        answerScrape(page);
        await draftProfile(await stored(id));
        await expect(isWebsiteUnread()).resolves.toBe(isUnread);
      }

      const described = await web(
        organization.owner,
        "PATCH",
        `/organizations/${organization.organizationId}/product`,
        { description: "Reminds late payers of design studios" },
      );
      expect(described.status).toBe(httpStatus.OK);
      await expect(shownStates()).resolves.toEqual({
        leads: { activity: "reading_website", setupIssue: null },
        product: false,
      });
      await deliverBuild();
      await expect(stored(id)).resolves.toMatchObject({ onboardingStep: null, status: "ready" });
      await expect(shownStates()).resolves.toMatchObject({ leads: { setupIssue: null } });
    },
  );

  it("keeps the founder's own message when a setup outside onboarding is started again", async () => {
    const { id, organizationId } = await seedPaidSetup({
      icp: "",
      offer: "",
      onboardingStep: null,
      status: "needs_description",
    });
    const ownText = "Hi {first_name}, do clients pay you late?";
    await prisma.messageTemplate.create({
      data: { channel: "direct", fixedText: ownText, organizationId, productId: id, text: "Hi" },
    });
    answerScrape(acmePage);
    answerBrands({});
    answerModel(NO_BALANCE);
    await web(organization.owner, "PATCH", `/organizations/${organizationId}/product`, {
      description: "Reminds late payers of design studios",
    });
    await deliverBuild();
    await expect(shownStates()).resolves.toEqual(DELAYED);

    answerModel(acmeProfile, acmePlan);
    await tick();

    await expect(stored(id)).resolves.toMatchObject({ onboardingStep: null, status: "ready" });
    await expect(
      prisma.messageTemplate.findMany({ where: { channel: "direct", productId: id } }),
    ).resolves.toMatchObject([{ fixedText: ownText }]);
  });

  it("does not call the stalled analysis of an organization that has not paid a delay", async () => {
    const updatedAt = new Date(Date.now() - profileConstants.buildStalledAfterMs - time.ONE_SECOND);
    await seedPaidSetup({ status: "building", updatedAt });
    await prisma.organizationSubscription.deleteMany({
      where: { organizationId: organization.organizationId },
    });
    const res = await web(
      organization.owner,
      "GET",
      `/organizations/${organization.organizationId}/product`,
    );

    expect(OrganizationProductResponseSchema.parse(await res.json()).data).toMatchObject({
      isSetupDelayed: false,
      status: "building",
    });
  });

  it("lets the assistant explain the delay instead of asking for a description", async () => {
    const product = await refuseSetup();
    const explained = expect.stringMatching(/problem is on Huglead's side/u);

    await expect(getProductTool.call(caller(), {})).resolves.toMatchObject({
      status: "delayed",
      next_step: explained,
    });
    await expect(getStarted.call(caller(), {})).resolves.toMatchObject({ next_step: explained });
    await expect(listLeadsTool.call(caller(), {})).resolves.toMatchObject({ next_step: explained });

    await seedLead(product, { lead: { status: "ready" } });
    await expect(getStarted.call(caller(), {})).resolves.toMatchObject({
      next_step: expect.stringMatching(/list_leads.*problem is on Huglead's side/u),
    });
  });

  it("starts again for an owner and an admin, and for nobody else", async () => {
    await refuseSetup();
    const stranger = await seedPaidOrganization();

    await expect(retry(organization.member)).resolves.toBe(httpStatus.FORBIDDEN);
    await expect(retry(stranger.owner)).resolves.toBe(httpStatus.NOT_FOUND);
    expect(sentJobs).toEqual([]);

    await expect(retry(organization.admin)).resolves.toBe("started");
    await deliverBuild();
    await expect(retry(organization.owner)).resolves.toBe("started");

    await endPlan(organization);
    await expect(retry()).resolves.toBe(httpStatus.PAYMENT_REQUIRED);
  });

  it("starts one build for two tries at once, and none while it runs", async () => {
    await refuseSetup();

    const answers = await Promise.all([retry(), retry(organization.admin)]);

    expect(answers.toSorted()).toEqual(["running", "started"]);
    expect(sentJobs).toHaveLength(1);
    await expect(retry()).resolves.toBe("running");
    expect(sentJobs).toHaveLength(1);
  });

  it("takes a number of tries a day, which tries that start nothing do not use up", async () => {
    await refuseSetup();

    for (let round = 0; round < previewConstants.setupRetries.count; round += 1) {
      failNextSend(new Error("queue unavailable"));
      await expect(retry()).resolves.toBe(httpStatus.INTERNAL_SERVER_ERROR);
      await expect(retry()).resolves.toBe("started");
      await expect(retry()).resolves.toBe("running");
      await deliverBuild();
    }

    await expect(retry()).resolves.toBe("limit_reached");

    wait(time.ONE_DAY);
    await expect(retry()).resolves.toBe("started");
  });

  it("answers for a finished setup and for a missing product", async () => {
    const res = await web(organization.owner, "POST", retryPath());
    await expect(res.json()).resolves.toMatchObject({ message: errors.NOT_FOUND });

    await seedPaidSetup({ onboardingStep: null });
    await expect(retry()).resolves.toBe("finished");
    expect(sentJobs).toEqual([]);
  });
});
