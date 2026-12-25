import { type Prisma, prisma, type Product, repositories } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { previewConstants } from "../../src/engine/preview/constants.js";
import { profileConstants } from "../../src/engine/profile/constants.js";
import { subscribeProduct } from "../../src/engine/subscriptions.js";
import * as claims from "../../src/lib/claims.js";
import { previewService } from "../../src/services/index.js";
import type { PreviewStart } from "../../src/services/preview.service.js";
import { failNextSend, respondWith, sentJobs } from "../helpers/cloudflare-workers.js";
import { serveDurableObjects } from "../helpers/durable-objects.js";
import { memorySource, phraseQuery, resetEngine } from "../helpers/engine-source.js";
import {
  deleteStarters,
  previewTimes,
  seedOwned,
  seedStarter,
  seedUnpaid,
  subscribePaying,
} from "../helpers/preview.js";

type Starter = PreviewStart["user"];

const { mockLookup, mockReportError } = vi.hoisted(() => ({
  mockLookup: vi.fn(),
  mockReportError: vi.fn(),
}));

vi.mock("node:dns/promises", () => ({ lookup: mockLookup }));
vi.mock("../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/error-reporting.js")>()),
  reportError: mockReportError,
}));

const claimForReal = claims.claimOnce;
const { dayBudgetMicros, places, runCapMicros } = previewConstants;
const STARTED = { previewEndsAt: expect.any(Date), status: "started" };
const LIMIT_REACHED = { reason: "limit_reached", status: "refused" };
const NOT_ALLOWED = { reason: "not_allowed", status: "refused" };
const NOT_READY = { reason: "not_ready", status: "refused" };

let addressCount = 0;

function newIpAddress(): string {
  addressCount += 1;
  return `203.0.113.${String(addressCount)}`;
}

function newEmail(): string {
  return `${randomUUID()}@studio.example`;
}

async function startPreview(user: Starter, product: Product, ipAddress = newIpAddress()) {
  return previewService.startPreview({ ipAddress, organizationId: product.organizationId, user });
}

async function startAnalysis(
  user: Starter,
  { organizationId }: Pick<Product, "organizationId">,
  input: { description?: string; ipAddress?: string; website?: string } = {},
) {
  return previewService.startAnalysis({
    ipAddress: newIpAddress(),
    organizationId,
    step: "address",
    user,
    website: "acme.example",
    ...input,
  });
}

async function seedDescribed(
  starter: Pick<Starter, "id">,
  data: Partial<Prisma.ProductUncheckedCreateInput> = {},
): Promise<Product> {
  return seedOwned(starter, {
    description: "Reminds late payers",
    offer: "",
    onboardingStep: "goals",
    ...data,
  });
}

async function startCustomer(
  user: Starter,
  { organizationId }: Pick<Product, "organizationId">,
  ipAddress = newIpAddress(),
) {
  return previewService.startCustomer({ ipAddress, organizationId, user });
}

async function usedAt({ organizationId }: Product): Promise<Date | null> {
  const organization = await prisma.organization.findUniqueOrThrow({
    where: { id: organizationId },
  });

  return organization.previewUsedAt;
}

async function stored({ id }: Product) {
  return repositories.product.findById(id);
}

async function deleteOrganization({ organizationId }: Product): Promise<void> {
  await prisma.organization.update({
    where: { id: organizationId },
    data: { deletedAt: new Date() },
  });
}

async function expectOneStart(
  starter: Starter,
  product: Product,
  ipAddress = newIpAddress(),
): Promise<void> {
  const starts = Array.from({ length: 6 }, async () => startPreview(starter, product, ipAddress));
  const outcomes = await Promise.all(starts);
  const { previewEndsAt } = (await stored(product)) ?? {};

  expect(outcomes).toContainEqual({ previewEndsAt, status: "started" });
  expect(outcomes.filter(({ status }) => status === "refused")).toEqual(
    outcomes.filter(({ status }) => status === "refused").map(() => NOT_READY),
  );
}

async function outcomesOf(starts: ReadonlyArray<Promise<{ status: string }>>): Promise<string[]> {
  return (await Promise.all(starts)).map(({ status }) => status).toSorted();
}

beforeEach(async () => {
  addressCount = 0;
  mockLookup.mockReset().mockResolvedValue([{ address: "198.51.100.7", family: 4 }]);
  mockReportError.mockReset();
  await resetEngine();
  await deleteStarters();
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await resetEngine();
  await deleteStarters();
  await prisma.$disconnect();
});

describe("PreviewService.startPreview, on D1 (integration)", () => {
  it("opens one window of thirty minutes and queues its build", async () => {
    const robin = await seedStarter(newEmail());
    const product = await seedOwned(robin);

    const outcome = await startPreview(robin, product);

    expect(outcome).toEqual(STARTED);
    await expect(stored(product)).resolves.toMatchObject({
      previewEndsAt: "previewEndsAt" in outcome ? outcome.previewEndsAt : null,
      status: "building",
    });
    expect(sentJobs).toEqual([{ type: "profile.build", productId: product.id }]);
    await expect(startPreview(robin, product)).resolves.toEqual(outcome);
    expect(sentJobs).toHaveLength(1);
  });

  it("gives one organization one preview for ever, however often it is asked", async () => {
    const robin = await seedStarter(newEmail());
    const product = await seedOwned(robin);

    await expectOneStart(robin, product);
    expect(sentJobs).toHaveLength(1);

    await prisma.product.update({ where: { id: product.id }, data: { status: "ready" } });
    await subscribeProduct(phraseQuery(product, "rival"), new Date(), memorySource().sources);
    sentJobs.length = 0;
    serveDurableObjects();
    vi.useFakeTimers({
      now: Date.now() + previewConstants.windowMs + time.ONE_MINUTE,
      toFake: ["Date"],
    });

    try {
      await expect(startPreview(robin, product)).resolves.toEqual(LIMIT_REACHED);
    } finally {
      vi.useRealTimers();
    }

    expect(sentJobs).toEqual([]);
  });

  it("asks to wait while the same preview is being opened by another request", async () => {
    const robin = await seedStarter(newEmail());
    const product = await seedOwned(robin);
    const { usePreview } = repositories.organization;
    const during: unknown[] = [];
    vi.spyOn(repositories.organization, "usePreview").mockImplementationOnce(async (input) => {
      during.push(await startPreview(robin, product));
      const isUsed = await usePreview.call(repositories.organization, input);
      serveDurableObjects();
      during.push(await startPreview(robin, product));
      return isUsed;
    });

    await expect(startPreview(robin, product)).resolves.toEqual(STARTED);
    expect(during).toEqual([NOT_READY, NOT_READY]);
  });

  it("gives one person one preview over two organizations started at once", async () => {
    const robin = await seedStarter(newEmail());
    const products = [await seedOwned(robin), await seedOwned(robin)];

    const starts = products.map(async (product) => startPreview(robin, product));

    await expect(outcomesOf(starts)).resolves.toEqual(["refused", "started"]);
    expect(sentJobs).toHaveLength(1);
  });

  it.each([
    ["a +tag", "robin.doe+second@studio.example"],
    ["capitals", "Robin.Doe@Studio.Example"],
  ])("knows the same mailbox behind %s in another account", async (_case, email) => {
    const robin = await seedStarter("robin.doe@studio.example");
    await startPreview(robin, await seedOwned(robin));
    const again: Starter = { ...(await seedStarter(newEmail())), email };

    await expect(startPreview(again, await seedOwned(again))).resolves.toEqual(LIMIT_REACHED);
  });

  it("knows the same Gmail mailbox behind its dots", async () => {
    const robin: Starter = { ...(await seedStarter(newEmail())), email: "robindoe@gmail.com" };
    await startPreview(robin, await seedOwned(robin));
    const again: Starter = {
      ...(await seedStarter(newEmail())),
      email: "r.obin.doe+x@googlemail.com",
    };

    await expect(startPreview(again, await seedOwned(again))).resolves.toEqual(LIMIT_REACHED);
  });

  it("knows a person who changed the email of the account", async () => {
    const robin = await seedStarter(newEmail());
    await startPreview(robin, await seedOwned(robin));

    await expect(
      startPreview({ ...robin, email: newEmail() }, await seedOwned(robin)),
    ).resolves.toEqual(LIMIT_REACHED);
  });

  it("is not renewed by deleting the organization, or the account, and starting over", async () => {
    const email = newEmail();
    const robin = await seedStarter(email);
    const first = await seedOwned(robin);
    await startPreview(robin, first);
    await deleteOrganization(first);

    await expect(startPreview(robin, first)).resolves.toEqual(NOT_ALLOWED);
    await expect(startPreview(robin, await seedOwned(robin))).resolves.toEqual(LIMIT_REACHED);

    await prisma.organization.delete({ where: { id: first.organizationId } });
    await prisma.organizationMember.deleteMany({ where: { userId: robin.id } });
    await prisma.user.delete({ where: { id: robin.id } });
    const back = await seedStarter(email);

    await expect(startPreview(back, await seedOwned(back))).resolves.toEqual(LIMIT_REACHED);
  });

  it("refuses the third sign-up for one website, however it is written", async () => {
    const websites = [
      "https://acme.example",
      "https://www.acme.example:8443/pricing",
      "https://TRY.acme.example.",
    ];
    const outcomes = [];

    for (const url of websites) {
      const starter = await seedStarter(newEmail());
      outcomes.push(await startPreview(starter, await seedOwned(starter, { url })));
    }

    expect(outcomes).toEqual([STARTED, STARTED, LIMIT_REACHED]);
  });

  it("does not count pages of a store or a code host as one website", async () => {
    const outcomes = [];

    for (const app of ["one", "two", "three"]) {
      const starter = await seedStarter(newEmail());
      const url = `https://apps.apple.com/app/${app}`;
      outcomes.push(await startPreview(starter, await seedOwned(starter, { url })));
    }

    expect(outcomes).toEqual([STARTED, STARTED, STARTED]);
  });

  it("limits a product without a website by the other limits", async () => {
    const outcomes = [];

    for (let count = 0; count < places.previewsPerWebsite.count + 1; count += 1) {
      const starter = await seedStarter(newEmail());
      outcomes.push(await startPreview(starter, await seedOwned(starter, { url: null })));
    }

    expect(outcomes).toEqual([STARTED, STARTED, STARTED]);
  });

  it("allows five a day from one network, also when an IPv6 address moves within it", async () => {
    const allowed = places.previewsPerIpAddress.count;
    const starts = Array.from({ length: allowed + 2 }, async (_, index) => {
      const starter = await seedStarter(newEmail());
      return startPreview(starter, await seedOwned(starter), `2001:db8:1:2::${String(index + 1)}`);
    });

    const outcomes = await outcomesOf(starts);

    expect(outcomes.filter((status) => status === "started")).toHaveLength(allowed);
    const other = await seedStarter(newEmail());
    await expect(startPreview(other, await seedOwned(other), "2001:db8:1:3::1")).resolves.toEqual(
      STARTED,
    );
  });

  it.each(["active", "canceled", "past_due", "paused"] as const)(
    "refuses an organization with a subscription that is %s",
    async (status) => {
      const robin = await seedStarter(newEmail());
      const product = await seedOwned(robin);
      await subscribePaying(product.organizationId, status);

      await expect(startPreview(robin, product)).resolves.toEqual(NOT_ALLOWED);
      await expect(startAnalysis(robin, product)).resolves.toEqual(NOT_ALLOWED);
      await expect(startCustomer(robin, product)).resolves.toEqual(NOT_ALLOWED);
      expect(sentJobs).toEqual([]);
    },
  );

  it("refuses everyone but a verified owner", async () => {
    const robin = await seedStarter(newEmail());
    const alex = await seedStarter(newEmail());
    const sam = await seedStarter(newEmail());
    const product = await seedOwned(robin);
    await prisma.organizationMember.create({
      data: { organizationId: product.organizationId, role: "member", userId: alex.id },
    });

    const refusals = [alex, sam, { ...robin, emailVerified: false }].map(async (user) =>
      startPreview(user, product),
    );

    await expect(Promise.all(refusals)).resolves.toEqual([NOT_ALLOWED, NOT_ALLOWED, NOT_ALLOWED]);
  });

  it("refuses an organization that has searched before, and one of a third unpaid organization", async () => {
    const robin = await seedStarter(newEmail());
    const searched = await seedOwned(robin);
    await subscribeProduct(phraseQuery(searched, "rival"), new Date(), memorySource().sources);
    sentJobs.length = 0;

    await expect(startPreview(robin, searched)).resolves.toEqual(LIMIT_REACHED);

    const alex = await seedStarter(newEmail());
    const owned = [await seedOwned(alex), await seedOwned(alex), await seedOwned(alex)];
    const refusals = owned.map(async (product) => startPreview(alex, product));

    await expect(Promise.all(refusals)).resolves.toEqual(owned.map(() => LIMIT_REACHED));
    expect(sentJobs).toEqual([]);
  });

  it("gives the owner of a paying organization two in thirty days, and none after it lapses", async () => {
    const robin = await seedStarter(newEmail());
    const paying = await seedOwned(robin);
    await subscribePaying(paying.organizationId);
    const outcomes = [];

    for (let count = 0; count < places.previewsPerPayingOwner.count + 1; count += 1) {
      const product = await seedOwned(robin);
      outcomes.push(await startPreview(robin, product));
      await deleteOrganization(product);
    }

    expect(outcomes).toEqual([STARTED, STARTED, LIMIT_REACHED]);

    await prisma.organizationSubscription.updateMany({
      where: { organizationId: paying.organizationId },
      data: { status: "canceled" },
    });
    await expect(startPreview(robin, await seedOwned(robin))).resolves.toEqual(LIMIT_REACHED);
  });

  it("takes one of the two from the owner of a paying organization, however often it is asked", async () => {
    const robin = await seedStarter(newEmail());
    await subscribePaying((await seedOwned(robin)).organizationId);
    const first = await seedOwned(robin);

    await expectOneStart(robin, first);
    await deleteOrganization(first);

    await expect(startPreview(robin, await seedOwned(robin))).resolves.toEqual(STARTED);
  });

  it("starts no preview the day cannot pay for in full, counting the ones still open", async () => {
    await repositories.providerUsage.create({
      provider: "treg",
      operation: "preview:posts",
      units: 1,
      costMicros: dayBudgetMicros - 2 * runCapMicros,
    });
    const starts = Array.from({ length: 4 }, async () => {
      const starter = await seedStarter(newEmail());
      return startPreview(starter, await seedOwned(starter));
    });

    const outcomes = await outcomesOf(starts);

    expect(outcomes.filter((status) => status === "started")).toHaveLength(2);
  });

  it.each<[string, Partial<Prisma.ProductUncheckedCreateInput>]>([
    ["the analysis still runs", { status: "building", updatedAt: new Date() }],
    ["the profile is empty", { offer: "", status: "needs_description" }],
  ])("asks to wait while %s", async (_case, data) => {
    const robin = await seedStarter(newEmail());

    await expect(startPreview(robin, await seedOwned(robin, data))).resolves.toEqual(NOT_READY);
  });

  it("starts for a founder who described the company without an ideal customer", async () => {
    const robin = await seedStarter(newEmail());
    const product = await seedOwned(robin, { description: "Chases invoices", offer: "" });

    await expect(startPreview(robin, product)).resolves.toEqual(STARTED);
    expect(sentJobs).toEqual([{ type: "profile.build", productId: product.id }]);
  });

  it("asks to wait for an organization without a product", async () => {
    const robin = await seedStarter(newEmail());
    const product = await seedOwned(robin);
    await prisma.product.delete({ where: { id: product.id } });

    await expect(startPreview(robin, product)).resolves.toEqual(NOT_READY);
  });

  it.each(["the queue is down", "the product changed"])(
    "keeps the preview for later when %s",
    async (reason) => {
      const robin = await seedStarter(newEmail());
      const product = await seedOwned(robin);

      if (reason === "the queue is down") {
        failNextSend(new Error("queue unavailable"));
        await expect(startPreview(robin, product)).rejects.toThrow("queue unavailable");
      } else {
        vi.spyOn(repositories.product, "updateIfUnchanged").mockResolvedValueOnce(null);
        await expect(startPreview(robin, product)).resolves.toEqual(NOT_READY);
      }

      await expect(usedAt(product)).resolves.toBeNull();
      await expect(stored(product)).resolves.toMatchObject({
        previewEndsAt: null,
        status: "ready",
      });
      await expect(startPreview(robin, product)).resolves.toEqual(STARTED);
    },
  );

  it("may be started again when it never searched, on the same places and the same money", async () => {
    const robin = await seedStarter(newEmail());
    const product = await seedOwned(robin);
    const ipAddress = newIpAddress();
    await startPreview(robin, product, ipAddress);
    await prisma.product.update({ where: { id: product.id }, data: { status: "ready" } });
    const later = Date.now() + previewConstants.windowMs + time.ONE_MINUTE;
    vi.useFakeTimers({ now: later, toFake: ["Date"] });

    try {
      await expectOneStart(robin, product, ipAddress);
      expect(sentJobs).toHaveLength(2);

      const other = await seedOwned(robin);
      await expect(startPreview(robin, other)).resolves.toEqual(LIMIT_REACHED);

      vi.setSystemTime(later + previewConstants.windowMs + time.ONE_MINUTE);
      await prisma.product.update({ where: { id: product.id }, data: { status: "ready" } });
      await subscribeProduct(phraseQuery(product, "rival"), new Date(), memorySource().sources);
      sentJobs.length = 0;
      await expect(startPreview(robin, product, ipAddress)).resolves.toEqual(LIMIT_REACHED);
      expect(sentJobs).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps to the place it holds when another one is free again", async () => {
    const [first, second, third] = [
      await seedStarter(newEmail()),
      await seedStarter(newEmail()),
      await seedStarter(newEmail()),
    ];
    const url = "https://acme.example";
    const held = await seedOwned(second, { url });
    await startPreview(first, await seedOwned(first, { url }));
    await startPreview(second, held);
    await prisma.product.update({ where: { id: held.id }, data: { status: "ready" } });
    const firstPlace = "onboarding:previewsPerWebsite:acme.example:1";
    await claims.releaseClaim(firstPlace, (await claims.readClaim(firstPlace)) ?? "");
    vi.useFakeTimers({
      now: Date.now() + previewConstants.windowMs + time.ONE_MINUTE,
      toFake: ["Date"],
    });

    try {
      await expect(startPreview(second, held)).resolves.toEqual(STARTED);
      await expect(startPreview(third, await seedOwned(third, { url }))).resolves.toEqual(STARTED);
    } finally {
      vi.useRealTimers();
    }
  });

  it("is not started again when its money is nearly gone", async () => {
    const robin = await seedStarter(newEmail());
    const product = await seedOwned(robin);
    await repositories.providerUsage.create({
      provider: "openrouter",
      operation: "preview:profile.plan",
      units: 1,
      costMicros: runCapMicros - previewConstants.leastStartMicros + 1,
      productId: product.id,
    });

    await expect(startPreview(robin, product)).resolves.toEqual(LIMIT_REACHED);
    await expect(usedAt(product)).resolves.toBeNull();
  });

  it.each(["first", "last"])(
    "keeps no place when the answer to the %s claim is lost",
    async (which) => {
      const robin = await seedStarter(newEmail());
      const product = await seedOwned(robin);
      const claim = vi.spyOn(claims, "claimOnce");
      const lost = async (...input: Parameters<typeof claims.claimOnce>): Promise<boolean> => {
        await claimForReal(...input);
        throw new Error("answer lost");
      };

      if (which === "last") {
        claim
          .mockImplementationOnce(claimForReal)
          .mockImplementationOnce(claimForReal)
          .mockImplementationOnce(claimForReal);
      }

      claim.mockImplementationOnce(lost);

      await expect(startPreview(robin, product)).rejects.toThrow("answer lost");
      await expect(startPreview(robin, product)).resolves.toEqual(STARTED);
    },
  );

  it("starts nothing when the limits cannot be read", async () => {
    const robin = await seedStarter(newEmail());
    const product = await seedOwned(robin);
    respondWith("CLAIMS", "*", async () => {
      throw new Error("claims unavailable");
    });

    await expect(startPreview(robin, product)).rejects.toThrow("claims unavailable");
    await expect(usedAt(product)).resolves.toBeNull();
    expect(sentJobs).toEqual([]);
  });
});

describe("PreviewService.startAnalysis, on D1 (integration)", () => {
  async function seedAnalysed(
    starter: Starter,
    data: Partial<Prisma.ProductUncheckedCreateInput> = {},
  ): Promise<Product> {
    return seedOwned(starter, { onboardingStep: "address", ...data });
  }

  async function withoutProduct(starter: Starter): Promise<Product> {
    const product = await seedAnalysed(starter);
    await prisma.product.delete({ where: { id: product.id } });
    return product;
  }

  async function productOf({ organizationId }: Product): Promise<Product | null> {
    return repositories.product.findByOrganizationId(organizationId);
  }

  it("creates the product and queues its build, and saves the step", async () => {
    const robin = await seedStarter(newEmail());
    const empty = await withoutProduct(robin);

    const outcome = await startAnalysis(robin, empty, { website: "www.acme.example/en/" });

    const product = await productOf(empty);
    expect(outcome).toEqual({ product, status: "started" });
    expect(product).toMatchObject({
      description: null,
      name: "acme.example",
      onboardingStep: "address",
      previewEndsAt: null,
      status: "building",
      url: "https://www.acme.example/en",
    });
    expect(sentJobs).toEqual([
      {
        type: "profile.build",
        productId: product?.id,
        startedAt: product?.updatedAt.toISOString(),
      },
    ]);
  });

  it("starts over for another website, with nothing left of the first", async () => {
    const robin = await seedStarter(newEmail());
    const product = await seedAnalysed(robin, { onboardingStep: "payment" });

    await expect(
      startAnalysis(robin, product, { description: "Chases invoices", website: "other.example" }),
    ).resolves.toMatchObject({ product: { id: product.id }, status: "started" });
    await expect(stored(product)).resolves.toMatchObject({
      description: "Chases invoices",
      name: "other.example",
      offer: "",
      onboardingStep: "address",
      status: "building",
      url: "https://other.example",
    });
  });

  it("reads the same website again after a preview, but no other one", async () => {
    const robin = await seedStarter(newEmail());
    const product = await seedAnalysed(robin, {
      previewEndsAt: previewTimes.ended(),
      url: "https://acme.example",
    });

    await expect(startAnalysis(robin, product, { website: "other.example" })).resolves.toEqual(
      NOT_ALLOWED,
    );
    await expect(stored(product)).resolves.toEqual(product);
    await expect(startAnalysis(robin, product, { website: "acme.example" })).resolves.toMatchObject(
      { status: "started" },
    );
  });

  it("allows three a day for one person, over organizations and +tag addresses", async () => {
    const robin = await seedStarter("sam.poe@studio.example");
    const again: Starter = {
      ...(await seedStarter(newEmail())),
      email: "sam.poe+2@studio.example",
    };
    const starts = [robin, robin, again, again, robin].map(async (user) =>
      startAnalysis(user, await seedAnalysed(user)),
    );

    const outcomes = await outcomesOf(starts);

    expect(outcomes.filter((status) => status === "started")).toHaveLength(3);
    await expect(startAnalysis(again, await seedAnalysed(again))).resolves.toEqual(LIMIT_REACHED);
  });

  it("allows ten a day from one IP address", async () => {
    const outcomes = [];

    for (let count = 0; count < places.analysesPerIpAddress.count + 1; count += 1) {
      const starter = await seedStarter(newEmail());
      outcomes.push(
        await startAnalysis(starter, await seedAnalysed(starter), { ipAddress: "198.51.100.1" }),
      );
    }

    expect(outcomes.at(-2)).toMatchObject({ status: "started" });
    expect(outcomes.at(-1)).toEqual(LIMIT_REACHED);
  });

  it.each([
    ["10.0.0.1", [], "not_public"],
    ["gone.example", undefined, "not_found"],
  ])("refuses the website %s before it takes a place", async (website, addresses, reason) => {
    const robin = await seedStarter(newEmail());
    const product = await seedAnalysed(robin);

    if (addresses === undefined) {
      mockLookup.mockRejectedValue(new Error("ENOTFOUND"));
    }

    for (let count = 0; count < places.analysesPerPerson.count + 1; count += 1) {
      await expect(startAnalysis(robin, product, { website })).resolves.toEqual({
        reason,
        status: "refused",
      });
    }

    expect(sentJobs).toEqual([]);
  });

  it.each<[string, Partial<Prisma.ProductUncheckedCreateInput>]>([
    ["a build runs", { status: "building", updatedAt: new Date() }],
    ["a preview is open", { previewEndsAt: previewTimes.searching() }],
  ])("asks to wait while %s, without using up a place", async (_case, data) => {
    const robin = await seedStarter(newEmail());
    const product = await seedAnalysed(robin, data);

    for (let count = 0; count < places.analysesPerPerson.count + 1; count += 1) {
      await expect(startAnalysis(robin, product)).resolves.toEqual(NOT_READY);
    }
  });

  it("starts again after a build that never finished", async () => {
    const robin = await seedStarter(newEmail());
    const product = await seedAnalysed(robin, {
      status: "building",
      updatedAt: new Date(Date.now() - profileConstants.buildStalledAfterMs - time.ONE_MINUTE),
    });

    await expect(startAnalysis(robin, product)).resolves.toMatchObject({ status: "started" });
  });

  it("asks to wait when the product changes at the same moment", async () => {
    const robin = await seedStarter(newEmail());
    const product = await seedAnalysed(robin);
    vi.spyOn(repositories.product, "updateIfUnchanged").mockResolvedValueOnce(null);

    await expect(startAnalysis(robin, product)).resolves.toEqual(NOT_READY);
  });

  it("leaves the product ready to try again when the queue is down", async () => {
    const robin = await seedStarter(newEmail());
    const product = await seedAnalysed(robin);
    failNextSend(new Error("queue unavailable"));

    await expect(startAnalysis(robin, product)).rejects.toThrow("queue unavailable");
    await expect(stored(product)).resolves.toMatchObject({ status: "needs_description" });
    await expect(startAnalysis(robin, product)).resolves.toMatchObject({ status: "started" });
  });

  it("never overwrites a finished product that is not in onboarding", async () => {
    const robin = await seedStarter(newEmail());
    const product = await seedOwned(robin);

    await expect(startAnalysis(robin, product)).resolves.toEqual(NOT_ALLOWED);
    await expect(stored(product)).resolves.toEqual(product);
    expect(sentJobs).toEqual([]);
  });

  it("does nothing for an organization of someone else", async () => {
    const robin = await seedStarter(newEmail());

    await expect(startAnalysis(robin, await seedUnpaid())).resolves.toEqual(NOT_ALLOWED);
  });
});

describe("PreviewService.startCustomer, on D1 (integration)", () => {
  const WRITTEN = { icp: "Studio owners", keywordSuggestions: ["late invoices"], offer: "Reminds" };
  const stalledSince = () =>
    new Date(Date.now() - profileConstants.buildStalledAfterMs - time.ONE_MINUTE);

  it("queues the job of exactly this start", async () => {
    const robin = await seedStarter(newEmail());
    const product = await seedDescribed(robin);

    const outcome = await startCustomer(robin, product);

    const building = await stored(product);
    expect(outcome).toEqual({ product: building, status: "started" });
    expect(building).toEqual({
      ...product,
      onboardingStep: "customer",
      status: "building",
      updatedAt: building?.updatedAt,
    });
    expect(sentJobs).toEqual([
      {
        type: "customer.write",
        productId: product.id,
        startedAt: building?.updatedAt.toISOString(),
      },
    ]);
  });

  it("allows five a day for one person, over organizations and +tag addresses", async () => {
    const robin = await seedStarter("kim.poe@studio.example");
    const again: Starter = {
      ...(await seedStarter(newEmail())),
      email: "kim.poe+2@studio.example",
    };
    const starts = [robin, again, robin, again, robin, again, robin].map(async (user) =>
      startCustomer(user, await seedDescribed(user)),
    );

    const outcomes = await outcomesOf(starts);

    expect(outcomes.filter((status) => status === "started")).toHaveLength(5);
    await expect(startCustomer(again, await seedDescribed(again))).resolves.toEqual(LIMIT_REACHED);
  });

  it("allows fifteen a day from one IP address", async () => {
    const outcomes = [];

    for (let count = 0; count < 16; count += 1) {
      const starter = await seedStarter(newEmail());
      outcomes.push(await startCustomer(starter, await seedDescribed(starter), "198.51.100.2"));
    }

    expect(outcomes.at(-2)).toMatchObject({ status: "started" });
    expect(outcomes.at(-1)).toEqual(LIMIT_REACHED);
  });

  it.each<[string, Partial<Prisma.ProductUncheckedCreateInput>, object]>([
    ["is finished", { onboardingStep: null }, NOT_ALLOWED],
    ["has no description", { description: null }, NOT_ALLOWED],
    ["is being built", { status: "building", updatedAt: new Date() }, NOT_READY],
    ["is searched for in a preview", { previewEndsAt: previewTimes.searching() }, NOT_READY],
    ["is written already", WRITTEN, { product: expect.any(Object), status: "started" }],
  ])("queues nothing and takes no place when the product %s", async (_case, data, expected) => {
    const robin = await seedStarter(newEmail());
    const product = await seedDescribed(robin, data);

    for (let count = 0; count < places.customersPerPerson.count + 1; count += 1) {
      await expect(startCustomer(robin, product)).resolves.toEqual(expected);
    }

    await expect(stored(product)).resolves.toEqual(product);
    expect(sentJobs).toEqual([]);
  });

  it("starts for a description that was changed after the preview had searched", async () => {
    const robin = await seedStarter(newEmail());
    const product = await seedDescribed(robin, { previewEndsAt: previewTimes.searched() });

    await expect(startCustomer(robin, product)).resolves.toMatchObject({ status: "started" });
  });

  it("does nothing without a product, or for an organization of someone else", async () => {
    const robin = await seedStarter(newEmail());
    const product = await seedDescribed(robin);
    await prisma.product.delete({ where: { id: product.id } });

    await expect(startCustomer(robin, product)).resolves.toEqual(NOT_ALLOWED);
    await expect(startCustomer(robin, await seedUnpaid())).resolves.toEqual(NOT_ALLOWED);
  });

  it("starts again after a job that never finished, even when all is written", async () => {
    const robin = await seedStarter(newEmail());
    const product = await seedDescribed(robin, {
      ...WRITTEN,
      status: "building",
      updatedAt: stalledSince(),
    });

    await expect(startCustomer(robin, product)).resolves.toMatchObject({ status: "started" });
    expect(sentJobs).toHaveLength(1);
  });

  it("asks to wait when the product changes at the same moment", async () => {
    const robin = await seedStarter(newEmail());
    const product = await seedDescribed(robin);
    vi.spyOn(repositories.product, "updateIfUnchanged").mockResolvedValueOnce(null);

    await expect(startCustomer(robin, product)).resolves.toEqual(NOT_READY);
  });

  it("goes back to ready and gives the place back when the queue is down", async () => {
    const robin = await seedStarter(newEmail());
    const product = await seedDescribed(robin);

    for (let count = 0; count < places.customersPerPerson.count + 1; count += 1) {
      failNextSend(new Error("queue unavailable"));
      await expect(startCustomer(robin, product)).rejects.toThrow("queue unavailable");
      await expect(stored(product)).resolves.toMatchObject({ offer: "", status: "ready" });
    }

    await expect(startCustomer(robin, product)).resolves.toMatchObject({ status: "started" });
  });
});
