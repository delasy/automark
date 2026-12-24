import { describe, expect, it } from "vitest";
import { SignalRepository, type SignalCreate } from "../../src/repositories/signal.repository.js";
import { seedQuery, seedSignal } from "../helpers/d1-fixtures.js";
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
  authorHeadline: "Founder at Acme",
  companyName: "Acme",
  companyDomain: "acme.example",
  text: "Invented complaint",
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

    const first = await signals().insertMissing("reddit", [...batch, signalInput("s_0")]);
    const again = await signals().insertMissing("reddit", batch);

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
      authorHeadline: null,
      companyName: null,
      companyDomain: null,
      parentUrl: null,
      postedAt: POSTED_AT,
    });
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

  it("deletes every signal of one author and no other, and counts only the signals", async () => {
    const ada = "https://forum.example/user/ada";
    await seedSignal(d1.client, "s_1", { authorProfileUrl: ada });
    await seedSignal(d1.client, "s_2", { authorProfileUrl: ada });
    await seedSignal(d1.client, "s_3", { authorProfileUrl: "https://forum.example/user/bo" });
    await seedQuery(d1.client, "q_1");
    await signals().linkToQuery("q_1", ["s_1", "s_2", "s_3"], NOW);

    await expect(signals().deleteByAuthorProfileUrl(ada)).resolves.toBe(2);
    await expect(signals().findByIds(["s_1", "s_2", "s_3"])).resolves.toMatchObject([
      { id: "s_3" },
    ]);
  });
});
