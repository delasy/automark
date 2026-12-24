import type { ProductCompetitor } from "@huglead/storage-values";
import type { Product as ProductRow } from "@prisma/client";
import fc from "fast-check";
import assert from "node:assert/strict";
import { describe, expect, it } from "vitest";
import {
  ProductRepository,
  type Product,
  type ProductCreate,
} from "../../src/repositories/product.repository.js";
import { seedProduct, seedTeam } from "../helpers/d1-fixtures.js";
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
});

const ACME_URL = "https://acme.example";
const ACME: ProductCreate = {
  id: "p_1",
  teamId: "t_1",
  url: ACME_URL,
  slug: "acme",
  name: "Acme",
  status: "building",
};
const NO_PROFILES = { linkedinUrl: null, xHandle: null };
const RIVAL: ProductCompetitor = { name: "Rival", domain: "rival.example", ...NO_PROFILES };
const TWIN: ProductCompetitor = { name: "Twin", domain: "twin.example", ...NO_PROFILES };

function products(): ProductRepository {
  return new ProductRepository(d1.client);
}

function create(input: Partial<ProductCreate> = {}, limit = 5): Promise<boolean> {
  return products().createWithinLimit({ ...ACME, ...input }, { knownUrls: [ACME_URL], limit });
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
      await seedTeam(d1.client, "t_1");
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
    await seedTeam(d1.client, "t_1");
    await seedProduct(d1.client, "p_1", "t_1", { competitors: [{ ...rival, linkedinUrl }] });

    await expect(readProduct("p_1")).resolves.toMatchObject({ competitors: [RIVAL] });
  });

  it.each([
    ["competitors", [{ name: "Rival" }]],
    ["painPoints", "slow"],
    ["exclusions", [1]],
    ["keywords", [null]],
  ])("names the malformed %s column", async (column, value) => {
    await seedTeam(d1.client, "t_1");
    await seedProduct(d1.client, "p_1", "t_1", { [column]: value });

    await expect(products().findById("p_1")).rejects.toThrow(`product.${column}`);
  });

  it("refuses a column it could not read back, before anything is stored", async () => {
    await seedTeam(d1.client, "t_1");
    const product = await seedProduct(d1.client, "p_1", "t_1", { painPoints: ["slow"] });
    const malformed = [{ ...RIVAL, linkedinUrl: "linkedin.com/company/rival" }];

    await expect(
      products().update("p_1", { name: "Renamed", competitors: malformed }),
    ).rejects.toThrow("product.competitors");
    await expect(products().listByTeamId("t_1")).resolves.toEqual([product]);
  });

  it("creates a building product with empty lists once, which a later write can change", async () => {
    await seedTeam(d1.client, "t_1");

    await expect(create()).resolves.toBe(true);
    const created = await readProduct("p_1");
    expect(created).toMatchObject({
      ...ACME,
      description: null,
      offer: "",
      competitors: [],
      painPoints: [],
      exclusions: [],
    });

    await expect(create({ slug: "other", name: "Other", description: "Other" })).resolves.toBe(
      false,
    );
    await expect(products().findById("p_1")).resolves.toEqual(created);

    await expect(products().updateIfUnchanged(created, { status: "ready" })).resolves.toMatchObject(
      { status: "ready" },
    );
  });

  it("creates a product without a website, in the status asked for", async () => {
    await seedTeam(d1.client, "t_1");
    const input: Partial<ProductCreate> = { url: null, status: "needs_description" };

    await expect(create(input)).resolves.toBe(true);

    await expect(readProduct("p_1")).resolves.toMatchObject({ ...ACME, ...input });
  });

  it("creates nothing under a slug that any team's product has", async () => {
    await seedTeam(d1.client, "t_1");
    await seedTeam(d1.client, "t_2");
    const holder = await seedProduct(d1.client, "p_other", "t_2", { slug: "acme" });

    await expect(create()).resolves.toBe(false);

    await expect(products().listByTeamId("t_1")).resolves.toEqual([]);
    await expect(products().findById("p_other")).resolves.toEqual(holder);
  });

  it("creates nothing while the team has a website that the caller has not seen", async () => {
    await seedTeam(d1.client, "t_1");
    await seedTeam(d1.client, "t_2");
    await seedProduct(d1.client, "p_known", "t_1", { url: ACME_URL });
    await seedProduct(d1.client, "p_none", "t_1", { url: null });
    await seedProduct(d1.client, "p_other", "t_2");
    const { id } = await seedProduct(d1.client, "p_new", "t_1", { url: "https://new.example" });

    await expect(create()).resolves.toBe(false);
    await expect(products().findById("p_1")).resolves.toBeNull();

    await products().update(id, { url: null });
    await expect(create()).resolves.toBe(true);
  });

  it("creates no more of a team's products than the limit, also at the same moment", async () => {
    await seedTeam(d1.client, "t_1");
    await seedTeam(d1.client, "t_2");
    await seedProduct(d1.client, "p_other", "t_2");
    const createInTeam = async (id: string) => create({ id, slug: id.replace("_", "-") }, 3);

    const created = await Promise.all(["p_1", "p_2", "p_3", "p_4", "p_5"].map(createInTeam));

    expect(created.filter(Boolean)).toHaveLength(3);
    await expect(products().listByTeamId("t_1")).resolves.toHaveLength(3);
    await expect(createInTeam("p_6")).resolves.toBe(false);
    await expect(products().findById("p_6")).resolves.toBeNull();
  });

  it("changes a product only while it is as it was read", async () => {
    await seedTeam(d1.client, "t_1");
    await seedProduct(d1.client, "p_1", "t_1");
    const read = await readProduct("p_1");

    const changed = await products().updateIfUnchanged(read, { competitors: [RIVAL] });
    expect(changed).toMatchObject({ competitors: [RIVAL] });
    expect(changed?.updatedAt.getTime()).toBeGreaterThan(read.updatedAt.getTime());

    await expect(products().updateIfUnchanged(read, { competitors: [TWIN] })).resolves.toBeNull();
    await expect(products().findById("p_1")).resolves.toEqual(changed);
  });

  it("lets only one of several writers win who read the same product", async () => {
    await seedTeam(d1.client, "t_1");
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
    await seedTeam(d1.client, "t_1");
    await seedProduct(d1.client, "p_1", "t_1", { painPoints: ["slow"], exclusions: ["agencies"] });

    await expect(products().update("p_1", { name: "Renamed" })).resolves.toMatchObject({
      name: "Renamed",
      painPoints: ["slow"],
      exclusions: ["agencies"],
    });
  });

  it("finds a product by id only inside its own team", async () => {
    await seedTeam(d1.client, "t_1");
    await seedTeam(d1.client, "t_2");
    await seedProduct(d1.client, "p_1", "t_1");

    await expect(products().findByIdAndTeamId("p_1", "t_1")).resolves.toMatchObject({ id: "p_1" });
    await expect(products().findByIdAndTeamId("p_1", "t_2")).resolves.toBeNull();
    await expect(products().findById("p_none")).resolves.toBeNull();
  });

  it("lists a team's products, oldest first", async () => {
    await seedTeam(d1.client, "t_1");
    await seedTeam(d1.client, "t_2");
    await seedProduct(d1.client, "p_new", "t_1", { createdAt: new Date("2026-02-01T00:00:00Z") });
    await seedProduct(d1.client, "p_old", "t_1", { createdAt: new Date("2026-01-01T00:00:00Z") });
    await seedProduct(d1.client, "p_other", "t_2");

    const listed = await products().listByTeamId("t_1");

    expect(listed.map(({ id }) => id)).toEqual(["p_old", "p_new"]);
  });

  it("lists the products of more teams than one query can bind, and of no other", async () => {
    const teamIds = Array.from({ length: 101 }, (_, index) => `t_${String(index)}`);
    const all = [...teamIds, "t_other"];
    await d1.client.team.createMany({ data: all.map((id) => ({ id, name: id, slug: id })) });
    await d1.client.product.createMany({
      data: all.map((teamId) => ({
        teamId,
        name: teamId,
        competitors: [],
        painPoints: [],
        exclusions: [],
      })),
    });

    const listed = await products().listByTeamIds(teamIds);

    expect(listed.map(({ teamId }) => teamId).toSorted()).toEqual(teamIds.toSorted());
    await expect(products().listByTeamIds([])).resolves.toEqual([]);
  });

  it("finds a slug taken by any product but the one left out", async () => {
    await seedTeam(d1.client, "t_1");
    await seedProduct(d1.client, "p_1", "t_1", { slug: "acme" });

    await expect(products().isSlugTaken("acme")).resolves.toBe(true);
    await expect(products().isSlugTaken("acme", "p_2")).resolves.toBe(true);
    await expect(products().isSlugTaken("acme", "p_1")).resolves.toBe(false);
    await expect(products().isSlugTaken("other")).resolves.toBe(false);
  });

  it("deletes one product and frees its slug, and accepts one that is already gone", async () => {
    await seedTeam(d1.client, "t_1");
    await seedProduct(d1.client, "p_1", "t_1", { slug: "acme" });
    const other = await seedProduct(d1.client, "p_2", "t_1");

    await products().delete("p_1");
    await products().delete("p_1");

    await expect(products().listByTeamId("t_1")).resolves.toEqual([other]);
    await expect(products().isSlugTaken("acme")).resolves.toBe(false);
  });
});
