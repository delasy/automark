import { BuyingEvent, type ProductCompetitor } from "@huglead/storage-values";
import type { Product as ProductRow } from "@prisma/client";
import fc from "fast-check";
import assert from "node:assert/strict";
import { describe, expect, it } from "vitest";
import {
  ProductRepository,
  type Product,
  type ProductCreate,
} from "../../src/repositories/product.repository.js";
import { seedOrganization, seedProduct } from "../helpers/d1-fixtures.js";
import { useScratchPrisma } from "../helpers/scratch-d1.js";

const d1 = useScratchPrisma();
const PROPERTY_TIMEOUT_MS = 60_000;

const text = fc.string({ unit: "binary", minLength: 1, maxLength: 30 });
const stringList = fc.array(fc.string({ unit: "binary", maxLength: 30 }), { maxLength: 5 });
const padding = fc.constantFrom("", " ", "\n\t");
const paddedUrl = fc
  .tuple(padding, fc.webUrl(), padding)
  .map(([before, url, after]) => `${before}${url}${after}`);
const competitor: fc.Arbitrary<ProductCompetitor> = fc.record({
  name: text,
  domain: fc.domain(),
  linkedinUrl: fc.option(paddedUrl, { nil: null }),
  xHandle: fc.option(fc.stringMatching(/^\w+$/), { nil: null }),
});
const jsonColumns = fc.record({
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
    await expect(products().listByOrganizationId("t_1")).resolves.toEqual([product]);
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

  it.each([
    { has: "one", urls: ["https://other.example"] },
    { has: "one without a website", urls: [null] },
    { has: "two", urls: ["https://other.example", "https://third.example"] },
  ])("creates nothing for an organization that has $has, and changes nothing", async ({ urls }) => {
    await seedOrganization(d1.client, "t_1");

    for (const [index, url] of urls.entries()) {
      await seedProduct(d1.client, `p_known_${String(index)}`, "t_1", { url });
    }

    const before = await products().listByOrganizationId("t_1");

    await expect(create()).resolves.toBe(false);
    await expect(products().listByOrganizationId("t_1")).resolves.toEqual(before);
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
    await expect(products().listByOrganizationId("t_1")).resolves.toHaveLength(1);
    await expect(products().listByOrganizationId("t_2")).resolves.toEqual([other]);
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

  it("finds a product by id only inside its own organization", async () => {
    await seedOrganization(d1.client, "t_1");
    await seedOrganization(d1.client, "t_2");
    await seedProduct(d1.client, "p_1", "t_1");

    await expect(products().findByIdAndOrganizationId("p_1", "t_1")).resolves.toMatchObject({
      id: "p_1",
    });
    await expect(products().findByIdAndOrganizationId("p_1", "t_2")).resolves.toBeNull();
    await expect(products().findById("p_none")).resolves.toBeNull();
  });

  it("lists an organization's products, oldest first", async () => {
    await seedOrganization(d1.client, "t_1");
    await seedOrganization(d1.client, "t_2");
    await seedProduct(d1.client, "p_new", "t_1", { createdAt: new Date("2026-02-01T00:00:00Z") });
    await seedProduct(d1.client, "p_old", "t_1", { createdAt: new Date("2026-01-01T00:00:00Z") });
    await seedProduct(d1.client, "p_other", "t_2");

    const listed = await products().listByOrganizationId("t_1");

    expect(listed.map(({ id }) => id)).toEqual(["p_old", "p_new"]);
  });
});
