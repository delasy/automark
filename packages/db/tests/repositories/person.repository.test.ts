import { describe, expect, it } from "vitest";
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
});
