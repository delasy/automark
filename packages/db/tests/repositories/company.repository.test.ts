import { describe, expect, it } from "vitest";
import {
  CompanyRepository,
  type CompanyFacts,
  type CompanyLookup,
} from "../../src/repositories/company.repository.js";
import { useScratchPrisma } from "../helpers/scratch-d1.js";

const d1 = useScratchPrisma();

const PAGE = "https://linkedin.com/company/orbit";
const NOW = new Date("2026-12-01T00:00:00.000Z");
const FACTS: CompanyFacts = {
  country: "PT",
  description: "Invented tools",
  industry: "Software",
  location: "Lisbon",
  name: "Orbit",
  size: "11-50",
  type: "Private",
};
const LOOKUP: CompanyLookup = {
  domain: "orbit.example",
  enrichedAt: NOW,
  facts: FACTS,
  linkedinUrl: PAGE,
};

function companies(): CompanyRepository {
  return new CompanyRepository(d1.client);
}

describe("CompanyRepository on D1", () => {
  it.each([{ domain: "orbit.example" }, { linkedinUrl: PAGE }])(
    "stores a company once, also when asked several times at once: %o",
    async (identity) => {
      const found = await Promise.all(
        Array.from({ length: 5 }, async () => companies().findOrCreate(identity)),
      );

      expect(new Set(found.map(({ id }) => id)).size).toBe(1);
      expect(found[0]).toMatchObject({ ...identity, enrichedAt: null, name: null });
      await expect(d1.client.company.count()).resolves.toBe(1);
    },
  );

  it("keeps a lookup under both the website and the LinkedIn page", async () => {
    const { id } = await companies().findOrCreate({ linkedinUrl: PAGE });

    await companies().saveLookup(id, LOOKUP);

    const stored = { ...FACTS, domain: "orbit.example", enrichedAt: NOW, id, linkedinUrl: PAGE };
    await expect(companies().findOrCreate({ domain: "orbit.example" })).resolves.toMatchObject(
      stored,
    );
    await expect(companies().findOrCreate({ linkedinUrl: PAGE })).resolves.toMatchObject(stored);
  });

  it("fills in the row that already has the website, unless it was looked up itself", async () => {
    const waiting = await companies().findOrCreate({ domain: "orbit.example" });
    const known = await companies().findOrCreate({ domain: "nova.example" });
    await companies().saveLookup(known.id, {
      ...LOOKUP,
      domain: "nova.example",
      facts: { ...FACTS, name: "Nova" },
      linkedinUrl: null,
    });
    const { id } = await companies().findOrCreate({ linkedinUrl: PAGE });
    const other = await companies().findOrCreate({ linkedinUrl: `${PAGE}-two` });

    await companies().saveLookup(id, LOOKUP);
    await companies().saveLookup(other.id, {
      ...LOOKUP,
      domain: "nova.example",
      linkedinUrl: null,
    });

    await expect(companies().findById(id)).resolves.toMatchObject({ ...FACTS, domain: null });
    await expect(companies().findById(waiting.id)).resolves.toMatchObject({
      ...FACTS,
      domain: "orbit.example",
      enrichedAt: NOW,
    });
    await expect(companies().findById(known.id)).resolves.toMatchObject({ name: "Nova" });
  });

  it("remembers a lookup that found nothing, and changes nothing else", async () => {
    const { id } = await companies().findOrCreate({ domain: "orbit.example" });

    await companies().saveLookup(id, {
      domain: null,
      enrichedAt: NOW,
      facts: null,
      linkedinUrl: null,
    });

    await expect(companies().findById(id)).resolves.toMatchObject({
      domain: "orbit.example",
      enrichedAt: NOW,
      linkedinUrl: null,
      name: null,
    });
  });

  it("lists each company once, whichever keys name it, for more keys than one query takes", async () => {
    const domains = Array.from({ length: 120 }, (_, index) => `site-${String(index)}.example`);
    await d1.client.company.createMany({
      data: domains.map((domain, index) => ({ domain, id: `c_${String(index)}` })),
    });
    await d1.client.company.update({ where: { id: "c_0" }, data: { linkedinUrl: PAGE } });

    const listed = await companies().listByKeys({
      domains: [...domains, "unknown.example"],
      ids: ["c_0", "c_1"],
      linkedinUrls: [PAGE],
    });

    expect(listed.map(({ domain }) => domain).toSorted()).toEqual(domains.toSorted());
  });
});
