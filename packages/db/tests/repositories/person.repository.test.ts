import { describe, expect, it } from "vitest";
import { PersonRepository, type PersonData } from "../../src/repositories/person.repository.js";
import { seedLead, seedPerson, seedProduct, seedTeam } from "../helpers/d1-fixtures.js";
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

  it("creates a person once, also when asked several times at once, and changes nothing after", async () => {
    const created = await Promise.all(
      Array.from({ length: 5 }, async () => people().createIfMissing(ADA, NO_MATCH)),
    );
    expect(new Set(created.map(({ id }) => id)).size).toBe(1);
    expect(created[0]).toMatchObject({ ...NO_MATCH, profileUrl: ADA });

    await people().upsert(ADA, MATCH);

    await expect(people().createIfMissing(ADA, NO_MATCH)).resolves.toMatchObject(MATCH);
  });

  it("deletes one person, safe to repeat, and leaves their lead without a person", async () => {
    await seedTeam(d1.client, "t_1");
    await seedProduct(d1.client, "p_1", "t_1");
    await seedPerson(d1.client, "ada", { profileUrl: ADA });
    await seedPerson(d1.client, "bo");
    await seedLead(d1.client, "l_1", { teamId: "t_1", productId: "p_1" }, { personId: "ada" });

    await people().deleteByProfileUrl(ADA);
    await people().deleteByProfileUrl(ADA);

    await expect(d1.client.person.findMany()).resolves.toMatchObject([{ id: "bo" }]);
    await expect(d1.client.lead.findUniqueOrThrow({ where: { id: "l_1" } })).resolves.toMatchObject(
      { personId: null },
    );
  });
});
