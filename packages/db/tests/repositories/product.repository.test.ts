import {
  BuyingEvent,
  ownAccountNames,
  type OwnAccounts,
  type ProductCompetitor,
} from "@huglead/storage-values";
import type { Product as ProductRow } from "@prisma/client";
import fc from "fast-check";
import assert from "node:assert/strict";
import { describe, expect, it } from "vitest";
import {
  isOnboarding,
  isSetUp,
  ProductRepository,
  type Product,
  type ProductCreate,
} from "../../src/repositories/product.repository.js";
import {
  NO_ACCOUNTS,
  seedOrganization,
  seedProduct,
  seedSubscription,
} from "../helpers/d1-fixtures.js";
import { useScratchPrisma } from "../helpers/scratch-d1.js";

const d1 = useScratchPrisma();
const PROPERTY_TIMEOUT_MS = 60_000;

const text = fc.string({ unit: "binary", minLength: 1, maxLength: 30 });
const stringList = fc.array(fc.string({ unit: "binary", maxLength: 30 }), { maxLength: 5 });
const padding = fc.constantFrom("", " ", "\n\t");
const paddedUrl = fc
  .tuple(padding, fc.webUrl(), padding)
  .map(([before, url, after]) => `${before}${url}${after}`);
const handle = fc.option(fc.stringMatching(/^\w+$/), { nil: null });
const competitor: fc.Arbitrary<ProductCompetitor> = fc.record({
  name: text,
  domain: fc.option(fc.domain(), { nil: null }),
  linkedinUrl: fc.option(paddedUrl, { nil: null }),
  xHandle: handle,
});
const ownAccounts: fc.Arbitrary<OwnAccounts> = fc.record({
  companyLinkedinUrl: fc.option(fc.webUrl(), { nil: null }),
  companyXHandle: handle,
  personalLinkedinUrl: fc.option(fc.webUrl(), { nil: null }),
  personalXHandle: handle,
  confirmed: fc.subarray([...ownAccountNames]),
});
const jsonColumns = fc.record({
  ownAccounts,
  competitors: fc.array(competitor, { maxLength: 4 }),
  painPoints: stringList,
  exclusions: stringList,
  keyFeatures: stringList,
  socialProof: stringList,
  targetTitles: stringList,
  targetIndustries: stringList,
  targetLocations: stringList,
  targetCompanyTypes: stringList,
  targetCompanySizes: stringList,
  keywords: stringList,
  keywordSuggestions: stringList,
  trackedEvents: fc.subarray(Object.values(BuyingEvent)),
});

const ACME: ProductCreate = {
  id: "p_1",
  organizationId: "t_1",
  url: "https://acme.example",
  name: "Acme",
};
const NO_PROFILES = { linkedinUrl: null, xHandle: null };
const RIVAL: ProductCompetitor = { name: "Rival", domain: "rival.example", ...NO_PROFILES };
const TWIN: ProductCompetitor = { name: "Twin", domain: "twin.example", ...NO_PROFILES };

function products(): ProductRepository {
  return new ProductRepository(d1.client);
}

function create(input: Partial<ProductCreate> = {}): Promise<boolean> {
  return products().createIfOrganizationHasNone({ ...ACME, ...input });
}

function withTrimmedUrls<T extends Pick<Product, "competitors">>(columns: T): T {
  return {
    ...columns,
    competitors: columns.competitors.map((rival) => ({
      ...rival,
      linkedinUrl: rival.linkedinUrl?.trim() ?? null,
    })),
  };
}

async function readProduct(id: string): Promise<Product> {
  const product = await products().findById(id);
  assert(product);

  return product;
}

async function stored(id: string): Promise<ProductRow> {
  return d1.client.product.findUniqueOrThrow({ where: { id } });
}

describe("isOnboarding", () => {
  it.each([
    [null, null, false],
    ["address", null, true],
    [null, new Date(), true],
  ])("with step %s and preview end %s is %s", (onboardingStep, previewEndsAt, expected) => {
    expect(isOnboarding({ onboardingStep, previewEndsAt })).toBe(expected);
  });
});

describe("isSetUp", () => {
  it.each([
    ["finished", { offer: "Reminds late payers", onboardingStep: null, previewEndsAt: null }, true],
    ["never described", { offer: "", onboardingStep: null, previewEndsAt: null }, false],
    [
      "still in the setup",
      { offer: "Reminds late payers", onboardingStep: "payment", previewEndsAt: null },
      false,
    ],
  ])("tells for a product that is %s", (_case, product, expected) => {
    expect(isSetUp(product)).toBe(expected);
  });
});

describe("ProductRepository on D1", () => {
  it(
    "stores and reads back every competitor and list as updated, with trimmed links",
    async () => {
      await seedOrganization(d1.client, "t_1");
      await seedProduct(d1.client, "p_1", "t_1");

      await fc.assert(
        fc.asyncProperty(jsonColumns, jsonColumns, async (first, second) => {
          const updated = await products().update("p_1", first);
          expect(updated).toMatchObject(withTrimmedUrls(first));
          await expect(stored("p_1")).resolves.toEqual(updated);
          await expect(products().findById("p_1")).resolves.toEqual(updated);

          const again = await products().updateIfUnchanged(updated, second);
          expect(again).toMatchObject(withTrimmedUrls(second));
          await expect(stored("p_1")).resolves.toEqual(again);
        }),
        { numRuns: 25 },
      );
    },
    PROPERTY_TIMEOUT_MS,
  );

  it("reads a competitor stored before X handles were known as one without a handle", async () => {
    const { linkedinUrl, xHandle: _missing, ...rival } = RIVAL;
    await seedOrganization(d1.client, "t_1");
    await seedProduct(d1.client, "p_1", "t_1", { competitors: [{ ...rival, linkedinUrl }] });

    await expect(readProduct("p_1")).resolves.toMatchObject({ competitors: [RIVAL] });
  });

  it.each([
    ["competitors", [{ name: "Rival" }]],
    ["painPoints", "slow"],
    ["exclusions", [1]],
    ["keywords", [null]],
    ["ownAccounts", { companyXHandle: "not a handle" }],
  ])("names the malformed %s column", async (column, value) => {
    await seedOrganization(d1.client, "t_1");
    await seedProduct(d1.client, "p_1", "t_1", { [column]: value });

    await expect(products().findById("p_1")).rejects.toThrow(`product.${column}`);
  });

  it("refuses a column it could not read back, before anything is stored", async () => {
    await seedOrganization(d1.client, "t_1");
    const product = await seedProduct(d1.client, "p_1", "t_1", { painPoints: ["slow"] });
    const malformed = [{ ...RIVAL, linkedinUrl: "linkedin.com/company/rival" }];

    await expect(
      products().update("p_1", { name: "Renamed", competitors: malformed }),
    ).rejects.toThrow("product.competitors");
    await expect(products().findById("p_1")).resolves.toEqual(product);
  });

  it("creates a building product with empty lists once, which a later write can change", async () => {
    await seedOrganization(d1.client, "t_1");

    await expect(create()).resolves.toBe(true);
    const created = await readProduct("p_1");
    expect(created).toMatchObject({
      ...ACME,
      description: null,
      status: "building",
      offer: "",
      competitors: [],
      painPoints: [],
      exclusions: [],
    });

    await expect(create({ name: "Other", description: "Other" })).resolves.toBe(false);
    await expect(products().findById("p_1")).resolves.toEqual(created);

    await expect(products().updateIfUnchanged(created, { status: "ready" })).resolves.toMatchObject(
      { status: "ready" },
    );
  });

  it("creates a product without a website in the state it is given", async () => {
    await seedOrganization(d1.client, "t_1");

    await create({ onboardingStep: "profile", status: "needs_description", url: null });

    await expect(readProduct("p_1")).resolves.toMatchObject({
      onboardingStep: "profile",
      ownAccounts: NO_ACCOUNTS,
      status: "needs_description",
      url: null,
    });
  });

  it.each([
    { has: "a product", url: "https://other.example" },
    { has: "one without a website", url: null },
  ])("creates nothing for an organization that has $has, and changes nothing", async ({ url }) => {
    await seedOrganization(d1.client, "t_1");
    const known = await seedProduct(d1.client, "p_known", "t_1", { url });

    await expect(create()).resolves.toBe(false);
    await expect(products().listByOrganizationIds(["t_1"])).resolves.toEqual([known]);
  });

  it("creates one product of an organization at the same moment, whatever other organizations have", async () => {
    await seedOrganization(d1.client, "t_1");
    await seedOrganization(d1.client, "t_2");
    const other = await seedProduct(d1.client, "p_other", "t_2");

    const created = await Promise.all(
      ["p_1", "p_2", "p_3", "p_4", "p_5"].map(async (id) =>
        create({ id, url: `https://${id}.example` }),
      ),
    );

    expect(created.filter(Boolean)).toHaveLength(1);
    await expect(d1.client.product.count({ where: { organizationId: "t_1" } })).resolves.toBe(1);
    await expect(products().findByOrganizationId("t_2")).resolves.toEqual(other);
  });

  it("creates nothing under an id that another organization's product has", async () => {
    await seedOrganization(d1.client, "t_1");
    await seedOrganization(d1.client, "t_2");
    const other = await seedProduct(d1.client, "p_1", "t_2");

    await expect(create()).resolves.toBe(false);
    await expect(products().findById("p_1")).resolves.toEqual(other);
  });

  it("changes a product only while it is as it was read", async () => {
    await seedOrganization(d1.client, "t_1");
    await seedProduct(d1.client, "p_1", "t_1");
    const read = await readProduct("p_1");

    const changed = await products().updateIfUnchanged(read, { competitors: [RIVAL] });
    expect(changed).toMatchObject({ competitors: [RIVAL] });
    expect(changed?.updatedAt.getTime()).toBeGreaterThan(read.updatedAt.getTime());

    await expect(products().updateIfUnchanged(read, { competitors: [TWIN] })).resolves.toBeNull();
    await expect(products().findById("p_1")).resolves.toEqual(changed);
  });

  it("lets only one of several writers win who read the same product", async () => {
    await seedOrganization(d1.client, "t_1");
    await seedProduct(d1.client, "p_1", "t_1");
    const read = await readProduct("p_1");

    const results = await Promise.all(
      ["A", "B", "C", "D", "E"].map(async (name) => products().updateIfUnchanged(read, { name })),
    );

    const winners = results.filter((result) => result !== null);
    expect(winners).toHaveLength(1);
    await expect(products().findById("p_1")).resolves.toEqual(winners[0]);
  });

  it("leaves the lists alone when an update does not name them", async () => {
    await seedOrganization(d1.client, "t_1");
    await seedProduct(d1.client, "p_1", "t_1", { painPoints: ["slow"], exclusions: ["agencies"] });

    await expect(products().update("p_1", { name: "Renamed" })).resolves.toMatchObject({
      name: "Renamed",
      painPoints: ["slow"],
      exclusions: ["agencies"],
    });
  });

  it("finds the product of an organization, or of several, and nothing for one without", async () => {
    for (const id of ["t_1", "t_2", "t_3", "t_none"]) {
      await seedOrganization(d1.client, id);
    }

    const first = await seedProduct(d1.client, "p_1", "t_1");
    const second = await seedProduct(d1.client, "p_2", "t_2");
    await seedProduct(d1.client, "p_3", "t_3");

    await expect(products().findByOrganizationId("t_1")).resolves.toEqual(first);
    await expect(products().findByOrganizationId("t_none")).resolves.toBeNull();
    await expect(products().findById("p_none")).resolves.toBeNull();

    const listed = await products().listByOrganizationIds(["t_1", "t_none", "t_2"]);
    expect(listed.toSorted((a, b) => a.id.localeCompare(b.id))).toEqual([first, second]);
  });
});

describe("ProductRepository.saveProgress on D1", () => {
  it("stores fields as often as asked without counting as a change, until there is one", async () => {
    await seedOrganization(d1.client, "t_1");
    await seedProduct(d1.client, "p_1", "t_1", { status: "building" });
    const read = await readProduct("p_1");
    const titles = { targetTitles: ["Studio owner"] };
    const words = { keywords: ["late invoices"], keywordSuggestions: ["unpaid work"] };

    await expect(products().saveProgress(read, titles)).resolves.toBe(true);
    await expect(products().saveProgress(read, words)).resolves.toBe(true);
    const progressed = { ...read, ...titles, ...words };
    await expect(products().findById("p_1")).resolves.toEqual(progressed);

    const changed = await products().updateIfUnchanged(read, { status: "ready" });
    expect(changed).toMatchObject({ ...titles, ...words, status: "ready" });
    await expect(products().saveProgress(read, { targetTitles: ["Late"] })).resolves.toBe(false);
    await expect(products().findById("p_1")).resolves.toEqual(changed);
  });
});

describe("ProductRepository.saveMessageMode on D1", () => {
  it("says whether the choice changed, and touches nothing else", async () => {
    await seedOrganization(d1.client, "t_1");
    await seedProduct(d1.client, "p_1", "t_1");
    const before = await readProduct("p_1");

    await expect(products().saveMessageMode("p_1", "ai")).resolves.toBe(false);
    await expect(products().saveMessageMode("p_1", "template")).resolves.toBe(true);
    await expect(products().saveMessageMode("p_1", "template")).resolves.toBe(false);

    await expect(readProduct("p_1")).resolves.toEqual({ ...before, messageMode: "template" });
  });
});

describe("ProductRepository.saveOnboardingStep on D1", () => {
  it("moves an onboarding along without touching anything else, and never starts one", async () => {
    await seedOrganization(d1.client, "t_1");
    await seedOrganization(d1.client, "t_2");
    await seedProduct(d1.client, "p_open", "t_1", { onboardingStep: "address" });
    await seedProduct(d1.client, "p_done", "t_2");
    const before = await d1.client.product.findMany({ orderBy: { id: "desc" } });

    await expect(products().saveOnboardingStep("t_1", { step: "payment" })).resolves.toBe(true);
    await expect(products().saveOnboardingStep("t_2", { step: "payment" })).resolves.toBe(false);

    await expect(d1.client.product.findMany({ orderBy: { id: "desc" } })).resolves.toEqual(
      before.map((row) => (row.id === "p_open" ? { ...row, onboardingStep: "payment" } : row)),
    );
  });

  it("moves it only from the step that was seen, or when it is there already", async () => {
    await seedOrganization(d1.client, "t_1");
    await seedProduct(d1.client, "p_1", "t_1", { onboardingStep: "customer" });
    const save = (step: string, seen: string) =>
      products().saveOnboardingStep("t_1", { seen, step });

    await expect(save("profile", "goals")).resolves.toBe(false);
    await expect(products().findById("p_1")).resolves.toMatchObject({ onboardingStep: "customer" });
    await expect(save("customer", "goals")).resolves.toBe(true);
    await expect(save("profile", "customer")).resolves.toBe(true);
    await expect(products().findById("p_1")).resolves.toMatchObject({ onboardingStep: "profile" });
  });
});

describe("ProductRepository.listPaidUnfinished on D1", () => {
  it("lists what a paying organization still has to finish, the longest waiting first", async () => {
    const at = (minute: number) => new Date(Date.UTC(2026, 5, 2, 12, minute));
    await seedOrganization(d1.client, "t_unpaid");
    const onboarding = { onboardingStep: "website", updatedAt: at(3) };
    const paid = {
      p_previewed: { previewEndsAt: at(0), status: "ready", updatedAt: at(2) },
      p_analysed: { ...onboarding, status: "ready" },
      p_described: { ...onboarding, offer: "Reminds late payers", status: "needs_description" },
      p_stalled: { ...onboarding, updatedAt: at(1) },
      p_unknown: { ...onboarding, status: "needs_description" },
      p_paused: { ...onboarding, status: "paused" },
      p_building: { ...onboarding, updatedAt: at(9) },
      p_finished: { status: "ready" },
      p_silent: { status: "building", updatedAt: at(4) },
    } as const;

    for (const [id, data] of Object.entries(paid)) {
      const organizationId = `t_${id}`;
      await seedOrganization(d1.client, organizationId);
      await seedSubscription(d1.client, organizationId);
      await seedProduct(d1.client, id, organizationId, data);
    }
    await seedProduct(d1.client, "p_unpaid", "t_unpaid", { ...onboarding, status: "ready" });

    const list = async (limit: number) =>
      products().listPaidUnfinished({ limit, untouchedSince: at(5) });

    expect((await list(2)).map(({ id }) => id)).toEqual(["p_stalled", "p_previewed"]);
    expect((await list(10)).map(({ id }) => id).toSorted()).toEqual([
      "p_analysed",
      "p_described",
      "p_previewed",
      "p_silent",
      "p_stalled",
    ]);
  });
});

describe("ProductRepository.listPayingWithChosenEvents on D1", () => {
  it("lists the ready products of paying organizations whose founder chose the events, even none", async () => {
    const chosen = { status: "ready", trackedEvents: ["job_change"] } as const;
    const cases = {
      p_chosen: { data: chosen, subscription: "active" },
      p_chose_none: { data: { ...chosen, trackedEvents: [] }, subscription: "trialing" },
      p_undecided: { data: { status: "ready" }, subscription: "active" },
      p_paused: { data: { ...chosen, status: "paused" }, subscription: "active" },
      p_lapsed: { data: chosen, subscription: "canceled" },
    } as const;

    for (const [id, { data, subscription }] of Object.entries(cases)) {
      const organizationId = `t_${id}`;
      await seedOrganization(d1.client, organizationId);
      await seedSubscription(d1.client, organizationId, { status: subscription });
      await seedProduct(d1.client, id, organizationId, data);
    }

    const listed = await products().listPayingWithChosenEvents();
    expect(listed.map(({ id }) => id).toSorted()).toEqual(["p_chose_none", "p_chosen"]);
  });
});
