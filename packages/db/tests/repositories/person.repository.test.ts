import fc from "fast-check";
import { beforeEach, describe, expect, it } from "vitest";
import { PersonRepository, type PersonData } from "../../src/repositories/person.repository.js";
import {
  seedLead,
  seedOrganization,
  seedPerson,
  seedProduct,
  seedSignal,
} from "../helpers/d1-fixtures.js";
import { useScratchPrisma } from "../helpers/scratch-d1.js";

const d1 = useScratchPrisma();

const PROPERTY_TIMEOUT_MS = 60_000;
const ADA = "https://forum.example/user/ada";
const NO_MATCH: PersonData = {
  company: null,
  email: null,
  enrichedAt: new Date("2026-06-01T00:00:00.000Z"),
  location: null,
  name: null,
  role: null,
};
const MATCH: PersonData = {
  company: "Acme",
  email: "ada@acme.example",
  enrichedAt: new Date("2026-09-01T00:00:00.000Z"),
  location: "Lisbon",
  name: "Ada Invented",
  role: "Founder",
};

function people(): PersonRepository {
  return new PersonRepository(d1.client);
}

describe("PersonRepository on D1", () => {
  it("remembers a lookup without a match, and refreshes the same person later", async () => {
    await expect(people().findByProfileUrl(ADA)).resolves.toBeNull();

    const unmatched = await people().upsert(ADA, NO_MATCH);
    expect(unmatched).toMatchObject({ ...NO_MATCH, profileUrl: ADA });
    await expect(people().findByProfileUrl(ADA)).resolves.toEqual(unmatched);

    const matched = await people().upsert(ADA, MATCH);
    expect(matched).toMatchObject({ ...MATCH, id: unmatched.id });
    await expect(people().findByProfileUrl(ADA)).resolves.toEqual(matched);
  });

  it("lists the people it knows, each once, for more links than one statement can bind", async () => {
    const grace = "https://forum.example/user/grace";
    await people().upsert(ADA, MATCH);
    await people().upsert(grace, NO_MATCH);
    const unknown = Array.from({ length: 170 }, (_, index) => `${ADA}-${String(index)}`);

    const found = await people().listByProfileUrls([ADA, ...unknown, ADA]);

    expect(found).toMatchObject([{ ...MATCH, profileUrl: ADA }]);
    await expect(people().listByProfileUrls([])).resolves.toEqual([]);
  });

  it("creates a person once, also when asked several times at once, and changes nothing after", async () => {
    const created = await Promise.all(
      Array.from({ length: 5 }, async () => people().createIfMissing(ADA, NO_MATCH)),
    );
    expect(new Set(created.map(({ id }) => id)).size).toBe(1);
    expect(created[0]).toMatchObject({ ...NO_MATCH, profileUrl: ADA });

    await people().upsert(ADA, MATCH);

    await expect(people().createIfMissing(ADA, NO_MATCH)).resolves.toMatchObject(MATCH);
  });

  it("links a person to a company once, and keeps the company a person has", async () => {
    await d1.client.company.createMany({ data: [{ id: "acme" }, { id: "rival" }] });
    await people().upsert(ADA, MATCH);

    await people().linkCompanyIfNone(ADA, "acme");
    await people().linkCompanyIfNone(ADA, "rival");

    await expect(people().findByProfileUrl(ADA)).resolves.toMatchObject({
      ...MATCH,
      companyId: "acme",
    });
  });

  it("finds the profiles stored under a name in any letter case, and no other name", async () => {
    const long = `Zoë ${"Invented".repeat(10)}`;
    await seedPerson(d1.client, "ada", { name: "Ada Ígnea" });
    await seedPerson(d1.client, "ada_x", { name: "ADA ÍGNEA" });
    await seedPerson(d1.client, "alike", { name: "Ada Ognea" });
    await seedPerson(d1.client, "longer", { name: "Ada Ígnea-Bo" });
    await seedPerson(d1.client, "nameless");
    await seedPerson(d1.client, "zoe", { name: long });
    await seedPerson(d1.client, "zoe_2", { name: `${long} II` });

    const found = await people().listProfileUrlsByName("ada ígnea");
    expect(found.toSorted()).toEqual([
      "https://forum.example/user/ada",
      "https://forum.example/user/ada_x",
    ]);
    await expect(people().listProfileUrlsByName(long.toUpperCase())).resolves.toEqual([
      "https://forum.example/user/zoe",
    ]);
    await expect(people().listProfileUrlsByName("%")).resolves.toEqual([]);
  });

  it("pages through every stored profile link once, in order, and through no other key", async () => {
    const owner = { organizationId: "t_1", productId: "p_1" };
    await seedOrganization(d1.client, "t_1");
    await seedProduct(d1.client, "p_1", "t_1");
    await seedPerson(d1.client, "both", { profileUrl: "https://x.com/both" });
    await seedLead(d1.client, "l_1", owner, { personKey: "https://x.com/both" });
    await seedLead(d1.client, "l_2", owner, { personKey: "https://x.com/lead" });
    await seedLead(d1.client, "l_3", owner, { personKey: "company:acme.example" });
    await seedLead(d1.client, "l_4", owner, { personKey: "linkedin:ada" });
    await seedSignal(d1.client, "s_1", {
      authorProfileUrl: "https://linkedin.com/in/ada",
      authorMemberUrl: "https://linkedin.com/in/ACoAAAda",
    });
    await seedSignal(d1.client, "s_2", { authorProfileUrl: "https://linkedin.com/in/ada" });
    await seedSignal(d1.client, "s_3");

    const pages = [await people().listStoredProfileUrls("https://", 2)];
    pages.push(await people().listStoredProfileUrls(String(pages[0]?.at(-1)), 2));
    pages.push(await people().listStoredProfileUrls(String(pages[1]?.at(-1)), 2));

    expect(pages).toEqual([
      ["https://linkedin.com/in/ACoAAAda", "https://linkedin.com/in/ada"],
      ["https://x.com/both", "https://x.com/lead"],
      [],
    ]);
  });

  it("deletes one person, safe to repeat, and leaves their lead without a person", async () => {
    await seedOrganization(d1.client, "t_1");
    await seedProduct(d1.client, "p_1", "t_1");
    await seedPerson(d1.client, "ada", { profileUrl: ADA });
    await seedPerson(d1.client, "bo");
    await seedLead(
      d1.client,
      "l_1",
      { organizationId: "t_1", productId: "p_1" },
      { personId: "ada" },
    );

    await seedLead(
      d1.client,
      "l_2",
      { organizationId: "t_1", productId: "p_1" },
      { personId: "ada" },
    );

    await expect(people().deleteByProfileUrl(ADA)).resolves.toBe(1);
    await expect(people().deleteByProfileUrl(ADA)).resolves.toBe(0);

    await expect(d1.client.person.findMany()).resolves.toMatchObject([{ id: "bo" }]);
    await expect(d1.client.lead.findUniqueOrThrow({ where: { id: "l_1" } })).resolves.toMatchObject(
      { personId: null },
    );
  });

  describe("deleting people without a lead", () => {
    const CUTOFF = new Date("2026-06-01T00:00:00.000Z");
    const OLD = new Date(CUTOFF.getTime() - 1);

    beforeEach(async () => {
      for (const [organizationId, productId] of [
        ["t_1", "p_1"],
        ["t_2", "p_2"],
      ] as const) {
        await seedOrganization(d1.client, organizationId);
        await seedProduct(d1.client, productId, organizationId);
      }
    });

    async function storedIds(): Promise<string[]> {
      const stored = await d1.client.person.findMany({ orderBy: { id: "asc" } });
      return stored.map(({ id }) => id);
    }

    it("deletes only who is old and behind no lead of any organization, oldest first", async () => {
      await seedPerson(d1.client, "older", { updatedAt: new Date(OLD.getTime() - 1) });
      await seedPerson(d1.client, "old", { ...MATCH, updatedAt: OLD });
      await seedPerson(d1.client, "young", { updatedAt: CUTOFF });
      await seedPerson(d1.client, "linked", { updatedAt: OLD });
      await seedPerson(d1.client, "keyed", { updatedAt: OLD });
      await seedPerson(d1.client, "shared", { updatedAt: OLD });
      const first = { organizationId: "t_1", productId: "p_1" };
      const second = { organizationId: "t_2", productId: "p_2" };
      await seedLead(d1.client, "l_1", first, { personId: "linked", status: "rejected" });
      await seedLead(d1.client, "l_2", first, { personKey: "https://forum.example/user/keyed" });
      await seedLead(d1.client, "l_3", first, { personId: "shared" });
      await seedLead(d1.client, "l_4", second, { personId: "shared", status: "hidden" });

      await expect(people().deleteWithoutLead(CUTOFF, 1)).resolves.toBe(1);
      await expect(storedIds()).resolves.toEqual(["keyed", "linked", "old", "shared", "young"]);
      await expect(people().deleteWithoutLead(CUTOFF, 10)).resolves.toBe(1);
      await expect(storedIds()).resolves.toEqual(["keyed", "linked", "shared", "young"]);

      await d1.client.organization.delete({ where: { id: "t_1" } });

      await expect(people().deleteWithoutLead(CUTOFF, 10)).resolves.toBe(2);
      await expect(storedIds()).resolves.toEqual(["shared", "young"]);
      await expect(
        d1.client.lead.findMany({ select: { id: true, personId: true } }),
      ).resolves.toEqual([{ id: "l_4", personId: "shared" }]);
    });

    it("keeps an old person who was found again just now and has no lead yet", async () => {
      await seedPerson(d1.client, "ada", { profileUrl: ADA, updatedAt: OLD });

      await people().createIfMissing(ADA, NO_MATCH);

      await expect(people().deleteWithoutLead(CUTOFF, 10)).resolves.toBe(0);
    });

    it(
      "never deletes a person behind a lead, whatever the leads and the dates",
      async () => {
        const ids = ["a", "b", "c", "d"];
        const lead = fc.record({
          by: fc.constantFrom("id", "key"),
          organization: fc.constantFrom("1", "2"),
          person: fc.constantFrom(...ids),
        });

        await fc.assert(
          fc.asyncProperty(
            fc.array(lead, { maxLength: 6 }),
            fc.array(fc.integer({ min: -2, max: 2 }), { minLength: 4, maxLength: 4 }),
            async (seeded, ages) => {
              await d1.client.lead.deleteMany();
              await d1.client.person.deleteMany();
              const updatedAt = (index: number) =>
                new Date(CUTOFF.getTime() + (ages[index] ?? 0) * 60_000);
              const urlOf = (id: string) => `https://forum.example/user/${id}`;

              for (const [index, id] of ids.entries()) {
                await seedPerson(d1.client, id, { updatedAt: updatedAt(index) });
              }

              for (const [index, { by, organization, person }] of seeded.entries()) {
                const owner = {
                  organizationId: `t_${organization}`,
                  productId: `p_${organization}`,
                };
                const id = `l_${String(index)}`;
                await d1.client.lead.deleteMany({
                  where: { personKey: urlOf(person), productId: owner.productId },
                });
                await seedLead(
                  d1.client,
                  id,
                  owner,
                  by === "id" ? { personId: person } : { personKey: urlOf(person) },
                );
              }

              const leads = await d1.client.lead.findMany();
              const kept = ids.filter(
                (id, index) =>
                  updatedAt(index) >= CUTOFF ||
                  leads.some(
                    ({ personId, personKey }) => personId === id || personKey === urlOf(id),
                  ),
              );
              await people().deleteWithoutLead(CUTOFF, 10);

              await expect(storedIds()).resolves.toEqual(kept);
              await expect(d1.client.lead.count()).resolves.toBe(leads.length);
            },
          ),
          { numRuns: 25 },
        );
      },
      PROPERTY_TIMEOUT_MS,
    );
  });
});
