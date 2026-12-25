import { describe, expect, it } from "vitest";
import { SignalRepository, type SignalCreate } from "../../src/repositories/signal.repository.js";
import {
  seedLead,
  seedOrganization,
  seedProduct,
  seedQuery,
  seedSignal,
} from "../helpers/d1-fixtures.js";
import { useScratchPrisma } from "../helpers/scratch-d1.js";

const d1 = useScratchPrisma();

const NOW = new Date("2026-06-01T12:00:00.000Z");
const POSTED_AT = new Date("2026-06-01T09:30:00.123Z");

const FULL_SIGNAL = {
  externalId: "full",
  kind: "complaining",
  url: "https://forum.example/full",
  authorName: "Ada Invented",
  authorHandle: "ada",
  authorProfileUrl: "https://forum.example/user/ada",
  authorMemberUrl: "https://forum.example/member/1",
  authorHeadline: "Founder at Acme",
  companyName: "Acme",
  companyDomain: "acme.example",
  text: 'Invented "complaint"\nwith a second line \u{1F600}',
  parentUrl: "https://forum.example/thread",
  postedAt: POSTED_AT,
} satisfies SignalCreate;

function signals(): SignalRepository {
  return new SignalRepository(d1.client);
}

function signalInput(externalId: string): SignalCreate {
  return {
    externalId,
    kind: "asking",
    url: `https://forum.example/${externalId}`,
    text: `Invented post ${externalId}`,
    postedAt: POSTED_AT,
  };
}

describe("SignalRepository on D1", () => {
  it("stores 200 signals in one call within D1's parameter limit and counts only the new ones", async () => {
    const batch = Array.from({ length: 200 }, (_, index) => signalInput(`s_${String(index)}`));
    await seedSignal(d1.client, "known", { externalId: "s_7" });
    await seedSignal(d1.client, "other_source", { externalId: "s_8", source: "x" });
    d1.resetStatements();

    const first = await signals().insertMissing("reddit", [...batch, signalInput("s_0")]);
    const inserts = d1.statements.filter((sql) => sql.includes('INSERT INTO "signal"'));
    const again = await signals().insertMissing("reddit", batch);

    expect(inserts).toHaveLength(3);
    expect(first.inserted).toBe(199);
    expect(new Set(first.ids).size).toBe(200);
    expect(first.ids).toContain("known");
    expect(first.ids).not.toContain("other_source");
    expect(again.inserted).toBe(0);
    expect(again.ids.toSorted()).toEqual(first.ids.toSorted());
  });

  it("reads a stored signal back with every field, and absent ones as null", async () => {
    const { ids } = await signals().insertMissing("web", [FULL_SIGNAL, signalInput("bare")]);

    const stored = await signals().findByIds(ids);

    expect(stored.find(({ externalId }) => externalId === "full")).toMatchObject({
      ...FULL_SIGNAL,
      source: "web",
    });
    expect(stored.find(({ externalId }) => externalId === "bare")).toMatchObject({
      authorName: null,
      authorHandle: null,
      authorProfileUrl: null,
      authorMemberUrl: null,
      authorHeadline: null,
      companyName: null,
      companyDomain: null,
      parentUrl: null,
      postedAt: POSTED_AT,
    });
    await expect(d1.client.signal.count({ where: { postedAt: POSTED_AT } })).resolves.toBe(2);
  });

  it("names the company of a signal until its website is known", async () => {
    await seedSignal(d1.client, "s_1");
    const name = async (companyName: string, companyDomain: string | null) => {
      await signals().nameCompany("s_1", { companyDomain, companyName });
      return signals().findByIds(["s_1"]);
    };

    await expect(name("Lumen", null)).resolves.toMatchObject([
      { companyDomain: null, companyName: "Lumen" },
    ]);
    const known = [{ companyDomain: "lumen.example", companyName: "Lumen Labs" }];
    await expect(name("Lumen Labs", "lumen.example")).resolves.toMatchObject(known);
    await expect(name("Orbit", "orbit.example")).resolves.toMatchObject(known);
  });

  it("links signals to a query once, however often it is asked", async () => {
    await seedQuery(d1.client, "q_1");
    const batch = Array.from({ length: 90 }, (_, index) => signalInput(`s_${String(index)}`));
    const { ids } = await signals().insertMissing("reddit", batch);

    await signals().linkToQuery("q_1", ids, NOW);
    await signals().linkToQuery("q_1", ids, NOW);

    const links = await d1.client.querySignal.findMany({ where: { queryId: "q_1" } });
    expect(links.map(({ signalId }) => signalId).toSorted()).toEqual(ids.toSorted());
    expect(links[0]?.createdAt).toEqual(NOW);
  });

  it("deletes every signal under any link of one author and no other, and counts only the signals", async () => {
    const ada = "https://forum.example/user/ada";
    const adaMember = "https://forum.example/member/1";
    const bo = "https://forum.example/user/bo";
    await seedSignal(d1.client, "s_1", { authorProfileUrl: ada });
    await seedSignal(d1.client, "s_2", { authorProfileUrl: ada, authorMemberUrl: adaMember });
    await seedSignal(d1.client, "s_3", { authorProfileUrl: adaMember });
    await seedSignal(d1.client, "s_4", { authorProfileUrl: bo, authorMemberUrl: adaMember });
    await seedSignal(d1.client, "s_5", { authorProfileUrl: bo });
    await seedSignal(d1.client, "s_6");
    const ids = ["s_1", "s_2", "s_3", "s_4", "s_5", "s_6"];
    await seedQuery(d1.client, "q_1");
    await signals().linkToQuery("q_1", ids, NOW);

    await expect(signals().deleteByAuthorProfileUrls([])).resolves.toBe(0);
    await expect(signals().deleteByAuthorProfileUrls([ada, adaMember])).resolves.toBe(4);

    const left = await signals().findByIds(ids);
    expect(left.map(({ id }) => id).toSorted()).toEqual(["s_5", "s_6"]);
  });

  it("finds every link connected to a profile, asked by any of them, and no one else's", async () => {
    const [name, member, newName] = ["ada", "ACoAAAda", "ada-new"].map(
      (slug) => `https://linkedin.com/in/${slug}`,
    );
    const bo = "https://linkedin.com/in/bo";
    const links = [name, member, newName].toSorted();
    await seedSignal(d1.client, "comment", { authorProfileUrl: name, authorMemberUrl: member });
    await seedSignal(d1.client, "renamed", { authorProfileUrl: newName, authorMemberUrl: member });
    await seedSignal(d1.client, "reaction", { authorProfileUrl: member, authorMemberUrl: member });
    await seedSignal(d1.client, "unconnected", { authorProfileUrl: name });
    await seedSignal(d1.client, "someone_else", {
      authorProfileUrl: bo,
      authorMemberUrl: "https://linkedin.com/in/ACoAABo",
    });
    await seedSignal(d1.client, "company");

    for (const link of links) {
      const connected = await signals().listConnectedProfileUrls(String(link));
      expect(connected.toSorted()).toEqual(links);
    }

    await expect(signals().listConnectedProfileUrls("https://x.com/ada")).resolves.toEqual([
      "https://x.com/ada",
    ]);
  });

  it("finds and deletes the authors under one profile, and those of a source without a link", async () => {
    const ada = "https://linkedin.com/in/ada";
    const linkedin = { source: "linkedin", authorName: "Ada Invented" } as const;
    await seedSignal(d1.client, "profile", { ...linkedin, authorProfileUrl: ada });
    await seedSignal(d1.client, "handle", { ...linkedin, authorHandle: "@Ada" });
    await seedSignal(d1.client, "nameless", { source: "linkedin" });
    await seedSignal(d1.client, "other_source", { source: "x", authorHandle: "ada" });
    await seedSignal(d1.client, "other_profile", {
      ...linkedin,
      authorHandle: "ada",
      authorProfileUrl: "https://linkedin.com/in/bo",
    });

    await expect(signals().listAuthorsByProfileUrl(ada)).resolves.toEqual([
      { ...linkedin, authorHandle: null, authorProfileUrl: ada },
    ]);
    await expect(signals().listAuthorsWithoutLink("linkedin")).resolves.toEqual([
      { ...linkedin, id: "handle", authorHandle: "@Ada", authorProfileUrl: null },
    ]);
    await expect(signals().deleteByAuthorProfileUrls([ada])).resolves.toBe(1);
    await expect(signals().deleteByIds(["handle", "unknown"])).resolves.toBe(1);
    await expect(signals().deleteByIds([])).resolves.toBe(0);

    const left = await d1.client.signal.findMany({ orderBy: { id: "asc" } });
    expect(left.map(({ id }) => id)).toEqual(["nameless", "other_profile", "other_source"]);
  });

  it("finds each author of a name once, in any letter case", async () => {
    const author = { source: "linkedin", authorProfileUrl: "https://linkedin.com/in/ada" } as const;
    await seedSignal(d1.client, "s_1", { ...author, authorName: "Ada Ígnea" });
    await seedSignal(d1.client, "s_2", { ...author, authorName: "Ada Ígnea" });
    await seedSignal(d1.client, "s_3", { authorHandle: "ada", authorName: "ADA ÍGNEA" });
    await seedSignal(d1.client, "s_4", { authorHandle: "bo", authorName: "Ada Ognea" });
    await seedSignal(d1.client, "s_5");

    const found = await signals().listAuthorsByName("ada ígnea");

    expect(found).toHaveLength(2);
    expect(found).toEqual(
      expect.arrayContaining([
        { ...author, authorHandle: null, authorName: "Ada Ígnea" },
        {
          authorHandle: "ada",
          authorName: "ADA ÍGNEA",
          authorProfileUrl: null,
          source: "reddit",
        },
      ]),
    );
  });

  it("deletes the oldest signals that led nowhere with what hangs on them, and counts only signals", async () => {
    const owner = { productId: "p_1", organizationId: "t_1" };
    const storedAt = (day: number) => new Date(Date.UTC(2026, 4, day));
    await seedOrganization(d1.client, "t_1");
    await seedProduct(d1.client, "p_1", "t_1");
    await seedQuery(d1.client, "q_1");

    for (const [index, id] of ["graded_lead", "top_of_lead", "s_1", "s_2", "s_3"].entries()) {
      await seedSignal(d1.client, id, { createdAt: storedAt(index + 1) });
      await signals().linkToQuery("q_1", [id], NOW);
    }

    await seedLead(d1.client, "l_1", owner, { topSignalId: "top_of_lead" });
    await d1.client.signalGrade.createMany({
      data: [
        { ...owner, signalId: "graded_lead", leadId: "l_1" },
        { ...owner, signalId: "s_1" },
        { ...owner, signalId: "s_2" },
      ],
    });

    await expect(signals().deleteWithoutLead(storedAt(5), 1)).resolves.toBe(1);
    await expect(signals().findByIds(["s_1", "s_2"])).resolves.toMatchObject([{ id: "s_2" }]);
    await expect(signals().deleteWithoutLead(storedAt(5), 10)).resolves.toBe(1);
    await expect(signals().deleteWithoutLead(storedAt(5), 10)).resolves.toBe(0);

    const kept = ["graded_lead", "s_3", "top_of_lead"];
    const links = await d1.client.querySignal.findMany();
    expect(links.map(({ signalId }) => signalId).toSorted()).toEqual(kept);
    await expect(d1.client.signalGrade.findMany()).resolves.toMatchObject([
      { signalId: "graded_lead" },
    ]);
  });
});
