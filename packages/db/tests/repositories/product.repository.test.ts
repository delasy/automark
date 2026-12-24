import type { ProductCompetitor } from "@huglead/storage-values";
import type { Product as ProductRow } from "@prisma/client";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { ProductRepository, type Product } from "../../src/repositories/product.repository.js";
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
});
const jsonColumns = fc.record({
  competitors: fc.array(competitor, { maxLength: 4 }),
  painPoints: stringList,
  exclusions: stringList,
});

type JsonColumns = Pick<Product, "competitors" | "exclusions" | "painPoints">;

function products(): ProductRepository {
  return new ProductRepository(d1.client);
}

function withTrimmedUrls(columns: JsonColumns): JsonColumns {
  return {
    ...columns,
    competitors: columns.competitors.map((rival) => ({
      ...rival,
      linkedinUrl: rival.linkedinUrl?.trim() ?? null,
    })),
  };
}

async function stored(id: string): Promise<ProductRow> {
  return d1.client.product.findUniqueOrThrow({ where: { id } });
}

describe("ProductRepository on D1", () => {
  it(
    "stores and reads back every competitor and list as created or updated, with trimmed links",
    async () => {
      await seedTeam(d1.client, "t_1");

      await fc.assert(
        fc.asyncProperty(jsonColumns, jsonColumns, async (first, second) => {
          const created = await products().create({
            teamId: "t_1",
            url: "https://acme.example",
            name: "Acme",
            ...first,
          });
          expect(created).toMatchObject(withTrimmedUrls(first));
          await expect(stored(created.id)).resolves.toEqual(created);
          await expect(products().findById(created.id)).resolves.toEqual(created);

          const updated = await products().update(created.id, second);
          expect(updated).toMatchObject(withTrimmedUrls(second));
          await expect(stored(created.id)).resolves.toEqual(updated);
        }),
        { numRuns: 25 },
      );
    },
    PROPERTY_TIMEOUT_MS,
  );

  it.each([
    ["competitors", [{ name: "Rival" }]],
    ["painPoints", "slow"],
    ["exclusions", [1]],
  ])("names the malformed %s column", async (column, value) => {
    await seedTeam(d1.client, "t_1");
    await seedProduct(d1.client, "p_1", "t_1", { [column]: value });

    await expect(products().findById("p_1")).rejects.toThrow(`product.${column}`);
  });

  it("refuses a column it could not read back, before anything is stored", async () => {
    await seedTeam(d1.client, "t_1");
    const product = { teamId: "t_1", url: "https://acme.example", name: "Acme" };
    const lists = { competitors: [], painPoints: ["slow"], exclusions: [] };
    const malformed = [
      { name: "Rival", domain: "rival.example", linkedinUrl: "linkedin.com/company/rival" },
    ];

    await expect(
      products().create({ ...product, ...lists, competitors: malformed }),
    ).rejects.toThrow("product.competitors");
    await expect(products().listByTeamId("t_1")).resolves.toEqual([]);

    const created = await products().create({ ...product, ...lists });
    await expect(
      products().update(created.id, { name: "Renamed", competitors: malformed }),
    ).rejects.toThrow("product.competitors");
    await expect(products().listByTeamId("t_1")).resolves.toEqual([created]);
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

  it("finds a product by id and by url only inside its own team", async () => {
    await seedTeam(d1.client, "t_1");
    await seedTeam(d1.client, "t_2");
    await seedProduct(d1.client, "p_1", "t_1", { url: "https://acme.example" });

    await expect(products().findByIdAndTeamId("p_1", "t_1")).resolves.toMatchObject({ id: "p_1" });
    await expect(products().findByIdAndTeamId("p_1", "t_2")).resolves.toBeNull();
    await expect(
      products().findByTeamIdAndUrl("t_1", "https://acme.example"),
    ).resolves.toMatchObject({ id: "p_1" });
    await expect(products().findByTeamIdAndUrl("t_2", "https://acme.example")).resolves.toBeNull();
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
});
