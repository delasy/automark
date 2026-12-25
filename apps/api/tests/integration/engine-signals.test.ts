import { type Prisma, prisma, repositories, type SignalQuery } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findStoredPerson, removableProfileUrl } from "../../src/engine/person-lookup.js";
import { profileHash, removePerson } from "../../src/engine/person.js";
import { storeSignals } from "../../src/engine/signals.js";
import type { NewSignal } from "../../src/engine/sources/adapter.js";
import { subscribeProduct } from "../../src/engine/subscriptions.js";
import {
  gradeJobsOf,
  memorySource,
  newSignal,
  phraseQuery,
  resetEngine,
  seedSubscriber,
  type Subscriber,
} from "../helpers/engine-source.js";

const NOW = new Date();

let product: Subscriber;
let query: SignalQuery;

const ROBIN = "https://x.com/robin_orbit";
const ROBIN_LINKEDIN = "https://linkedin.com/in/robin-example";
const ROBIN_MEMBER = "https://linkedin.com/in/ACoAAExampleRobin";
const NOTHING = { leads: 0, people: 0, signals: 0 };

async function seedLeadOf(
  { id: productId, organizationId }: Subscriber,
  personKey: string,
  data: Partial<Prisma.LeadUncheckedCreateInput> = {},
): Promise<void> {
  const { id: leadId } = await prisma.lead.create({
    data: { personKey, productId, organizationId, topScore: 80, messages: {}, ...data },
  });
  await prisma.leadEvent.create({
    data: { leadId, organizationId, type: "note", note: "Invented note" },
  });
}

async function seedLinkedInSignal(
  externalId: string,
  data: Partial<Prisma.SignalUncheckedCreateInput>,
): Promise<void> {
  await prisma.signal.create({
    data: {
      ...newSignal(externalId, { authorName: "Robin Example" }),
      source: "linkedin",
      ...data,
    },
  });
}

async function storedPersonKeys(): Promise<string[]> {
  const leads = await prisma.lead.findMany({ orderBy: { personKey: "asc" } });
  return leads.map(({ personKey }) => personKey);
}

async function removedLinks(links: readonly string[]): Promise<string[]> {
  const removed = await repositories.removedPerson.findExisting(links.map(profileHash));
  return links.filter((link) => removed.has(profileHash(link)));
}

async function storedSignalIds(): Promise<string[]> {
  const signals = await prisma.signal.findMany({ orderBy: { externalId: "asc" } });
  return signals.map(({ externalId }) => externalId);
}

beforeEach(async () => {
  await resetEngine();
  product = await seedSubscriber("subscriber");
  ({ query } = await subscribeProduct(
    phraseQuery(product, "orbit login"),
    NOW,
    memorySource().sources,
  ));
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await resetEngine();
  await prisma.$disconnect();
});

describe("storing signals on D1 (integration)", () => {
  it("drops signals older than 30 days or without a web link", async () => {
    const daysAgo = (days: number) => new Date(NOW.getTime() - days * time.ONE_DAY);
    const inserted = await storeSignals(
      query,
      [
        newSignal("just-in-time", { postedAt: daysAgo(29) }),
        newSignal("too-old", { postedAt: daysAgo(31) }),
        newSignal("undated", { postedAt: new Date(Number.NaN) }),
        newSignal("script", { url: "javascript:alert(1)" }),
        newSignal("relative", { url: "/posts/1" }),
      ],
      NOW,
    );

    expect(inserted).toBe(1);
    await expect(gradeJobsOf(product)).resolves.toEqual([["just-in-time"]]);
  });

  it("stores clean text and fields, and a parent link only when it is a web link", async () => {
    await storeSignals(
      query,
      [
        newSignal("a", {
          text: ` Is\u200B Orbit\u202E down?\n${"x".repeat(5000)}`,
          authorName: `\u2066Robin\u2069 ${"n".repeat(400)}`,
          authorHandle: "\uFEFFrobin",
          authorHeadline: "\u200B",
          authorProfileUrl: "https://www.reddit.com/u/Robin/?utm_source=share",
          companyName: "Orbit\u0000 Labs",
          companyDomain: "orbit.example",
          parentUrl: "javascript:alert(1)",
        }),
        newSignal("b", {
          authorProfileUrl: "mailto:robin@orbit.example",
          parentUrl: "https://forum.example/posts/parent",
        }),
      ],
      NOW,
    );

    const [first, second] = await prisma.signal.findMany({ orderBy: { externalId: "asc" } });
    expect(first).toMatchObject({
      text: `Is Orbit down?\n${"x".repeat(5000)}`.slice(0, 4000),
      authorName: `Robin ${"n".repeat(400)}`.slice(0, 300),
      authorHandle: "robin",
      authorHeadline: null,
      authorProfileUrl: "https://reddit.com/user/robin",
      companyName: "Orbit Labs",
      companyDomain: "orbit.example",
      parentUrl: null,
    });
    expect(second).toMatchObject({
      authorProfileUrl: null,
      parentUrl: "https://forum.example/posts/parent",
    });
  });
});

describe("removing a person on D1 (integration)", () => {
  it("deletes what is stored about them and never stores their signals again", async () => {
    const profileUrl = "https://x.com/robin_orbit";
    await storeSignals(
      query,
      [
        newSignal("theirs", { authorProfileUrl: profileUrl }),
        newSignal("someone-else", { authorProfileUrl: "https://x.com/sam_orbit" }),
      ],
      NOW,
    );
    const person = await prisma.person.create({ data: { profileUrl, name: "Robin" } });
    await prisma.lead.create({
      data: {
        organizationId: product.organizationId,
        productId: product.id,
        personId: person.id,
        personKey: profileUrl,
        topScore: 80,
        messages: {},
      },
    });

    await removePerson("https://twitter.com/Robin_Orbit/status/1?s=20");
    await removePerson(profileUrl);

    await expect(prisma.lead.count({ where: { productId: product.id } })).resolves.toBe(0);
    await expect(prisma.person.count()).resolves.toBe(0);
    await expect(
      storeSignals(
        query,
        [
          "https://twitter.com/robin_orbit",
          "http://mobile.twitter.com/ROBIN_ORBIT/",
          "https://www.x.com/robin_orbit/with_replies#top",
        ].map((authorProfileUrl, index) =>
          newSignal(`again-${String(index)}`, { authorProfileUrl }),
        ),
        NOW,
      ),
    ).resolves.toBe(0);
    await expect(prisma.signal.findMany()).resolves.toMatchObject([{ externalId: "someone-else" }]);
  });

  it("keeps nothing of a person removed while their signals are being stored", async () => {
    const profileUrl = "https://x.com/robin_orbit";
    const insertMissing = repositories.signal.insertMissing.bind(repositories.signal);
    vi.spyOn(repositories.signal, "insertMissing").mockImplementationOnce(async (...input) => {
      await removePerson(profileUrl);
      return insertMissing(...input);
    });

    await storeSignals(
      query,
      [
        newSignal("theirs", { authorProfileUrl: profileUrl }),
        newSignal("someone-else", { authorProfileUrl: "https://x.com/sam_orbit" }),
      ],
      NOW,
    );

    await expect(prisma.signal.findMany()).resolves.toMatchObject([{ externalId: "someone-else" }]);
    await expect(gradeJobsOf(product)).resolves.toEqual([["someone-else"]]);
  });

  it("finds and deletes one person in every organization, and nothing about anyone else", async () => {
    const other = await seedSubscriber("other-organization");
    await subscribeProduct(phraseQuery(other, "orbit login"), NOW, memorySource().sources);
    await storeSignals(
      query,
      [
        newSignal("theirs-1", { authorName: "Robin Example", authorProfileUrl: ROBIN }),
        newSignal("theirs-2", { authorName: "Robin E.", authorProfileUrl: ROBIN }),
        newSignal("someone-else", { authorProfileUrl: "https://x.com/sam_orbit" }),
      ],
      NOW,
    );
    const [robin, sam] = await Promise.all(
      [ROBIN, "https://x.com/sam_orbit"].map(async (profileUrl) =>
        prisma.person.create({ data: { profileUrl, name: "Robin Example" } }),
      ),
    );
    await seedLeadOf(product, ROBIN, { personId: robin?.id });
    await seedLeadOf(product, "company:orbit.example", { personId: robin?.id });
    await seedLeadOf(other, ROBIN);
    await seedLeadOf(other, "https://x.com/sam_orbit", { personId: sam?.id });
    await seedLeadOf(other, "company:orbit.example");
    const records = { leads: 3, people: 1, signals: 2 };

    await expect(findStoredPerson(ROBIN, "")).resolves.toEqual({
      isRemoved: false,
      linkedProfiles: [],
      names: ["Robin Example", "Robin E."],
      records,
      sameNameProfiles: ["https://x.com/sam_orbit"],
    });
    await expect(prisma.signalGrade.count()).resolves.toBe(6);
    await expect(removePerson(ROBIN)).resolves.toEqual(records);

    await expect(storedPersonKeys()).resolves.toEqual([
      "company:orbit.example",
      "https://x.com/sam_orbit",
    ]);
    await expect(
      prisma.lead.count({ where: { organizationId: other.organizationId } }),
    ).resolves.toBe(2);
    await expect(prisma.leadEvent.count()).resolves.toBe(2);
    await expect(storedSignalIds()).resolves.toEqual(["someone-else"]);
    await expect(prisma.signalGrade.count()).resolves.toBe(2);
    await expect(prisma.querySignal.count()).resolves.toBe(1);
    await expect(prisma.person.findMany()).resolves.toMatchObject([{ id: sam?.id }]);
    await expect(findStoredPerson(ROBIN, "")).resolves.toEqual({
      isRemoved: true,
      linkedProfiles: [],
      names: [],
      records: NOTHING,
      sameNameProfiles: [],
    });
  });

  it("puts a person nobody stored on the removed list, and can be run again", async () => {
    await expect(findStoredPerson(ROBIN, "Robin Example")).resolves.toEqual({
      isRemoved: false,
      linkedProfiles: [],
      names: [],
      records: NOTHING,
      sameNameProfiles: [],
    });
    await expect(removePerson(ROBIN)).resolves.toEqual(NOTHING);
    await expect(removePerson(ROBIN)).resolves.toEqual(NOTHING);

    await expect(prisma.removedPerson.count()).resolves.toBe(1);
    await expect(
      storeSignals(query, [newSignal("theirs", { authorProfileUrl: ROBIN })], NOW),
    ).resolves.toBe(0);
  });

  describe("with two LinkedIn links", () => {
    const LINKS = [ROBIN_LINKEDIN, ROBIN_MEMBER];
    const comment = { authorProfileUrl: ROBIN_LINKEDIN, authorMemberUrl: ROBIN_MEMBER };
    const reaction = { authorProfileUrl: ROBIN_MEMBER, authorMemberUrl: ROBIN_MEMBER };
    const someoneElse = {
      authorProfileUrl: "https://linkedin.com/in/sam-example",
      authorMemberUrl: "https://linkedin.com/in/ACoAAExampleSam",
    };

    async function seedBothLinks(): Promise<void> {
      await seedLinkedInSignal("comment", comment);
      await seedLinkedInSignal("reaction", reaction);
      await seedLinkedInSignal("someone-else", someoneElse);

      for (const profileUrl of [...LINKS, someoneElse.authorProfileUrl]) {
        await prisma.person.create({ data: { profileUrl, name: "Robin Example" } });
        await seedLeadOf(product, profileUrl);
      }
    }

    async function storeLinkedIn(...signals: NewSignal[]): Promise<number> {
      return storeSignals({ ...query, source: "linkedin" }, signals, NOW);
    }

    it.each([
      { asked: "the public name", profileUrl: ROBIN_LINKEDIN, other: ROBIN_MEMBER },
      { asked: "the member ID", profileUrl: ROBIN_MEMBER, other: ROBIN_LINKEDIN },
    ])("removes what is stored under both, asked by $asked", async ({ other, profileUrl }) => {
      await seedBothLinks();
      const records = { leads: 2, people: 2, signals: 2 };

      await expect(findStoredPerson(profileUrl, "")).resolves.toEqual({
        isRemoved: false,
        linkedProfiles: [other],
        names: ["Robin Example"],
        records,
        sameNameProfiles: [someoneElse.authorProfileUrl],
      });
      await expect(removePerson(profileUrl)).resolves.toEqual(records);

      await expect(storedSignalIds()).resolves.toEqual(["someone-else"]);
      await expect(storedPersonKeys()).resolves.toEqual([someoneElse.authorProfileUrl]);
      await expect(prisma.person.count()).resolves.toBe(1);
      await expect(removedLinks([...LINKS, ...Object.values(someoneElse)])).resolves.toEqual(LINKS);
    });

    it.each([
      {
        step: "deleting the signals",
        fail: () => vi.spyOn(repositories.signal, "deleteByAuthorProfileUrls"),
        left: { leads: 0, people: 0, signals: 2 },
      },
      {
        step: "deleting the first person",
        fail: () => vi.spyOn(repositories.person, "deleteByProfileUrl"),
        left: { leads: 1, people: 2, signals: 2 },
      },
      {
        step: "looking for the other link",
        fail: () => vi.spyOn(repositories.signal, "listConnectedProfileUrls"),
        left: { leads: 2, people: 2, signals: 2 },
      },
    ])("finishes a removal that failed while $step when it runs again", async ({ fail, left }) => {
      await seedBothLinks();
      fail().mockRejectedValueOnce(new Error("database unavailable"));

      await expect(removePerson(ROBIN_LINKEDIN)).rejects.toThrow("database unavailable");
      await expect(findStoredPerson(ROBIN_LINKEDIN, "")).resolves.toMatchObject({
        isRemoved: true,
        records: left,
      });

      await expect(removePerson(ROBIN_LINKEDIN)).resolves.toEqual(left);
      await expect(storedSignalIds()).resolves.toEqual(["someone-else"]);
      await expect(removedLinks(LINKS)).resolves.toEqual(LINKS);
    });

    it("blocks the second link when it first appears, and deletes what it had", async () => {
      await removePerson(ROBIN_LINKEDIN);
      await expect(storeLinkedIn(newSignal("before", reaction))).resolves.toBe(1);
      await seedLeadOf(product, ROBIN_MEMBER);

      await expect(
        storeLinkedIn(
          newSignal("reaction", reaction),
          newSignal("comment", comment),
          newSignal("someone-else", someoneElse),
        ),
      ).resolves.toBe(1);

      await expect(storedSignalIds()).resolves.toEqual(["someone-else"]);
      await expect(storedPersonKeys()).resolves.toEqual([]);
      await expect(removedLinks(LINKS)).resolves.toEqual(LINKS);
      await expect(storeLinkedIn(newSignal("later", reaction))).resolves.toBe(0);
    });

    it("keeps nothing under the second link of a person removed while it is being stored", async () => {
      const insertMissing = repositories.signal.insertMissing.bind(repositories.signal);
      vi.spyOn(repositories.signal, "insertMissing").mockImplementationOnce(async (...input) => {
        await removePerson(ROBIN_LINKEDIN);
        return insertMissing(...input);
      });

      await storeLinkedIn(newSignal("reaction", reaction), newSignal("comment", comment));

      await expect(storedSignalIds()).resolves.toEqual([]);
      await expect(removedLinks(LINKS)).resolves.toEqual(LINKS);
    });
  });

  it("lists the other links stored under the typed name, and leaves them alone", async () => {
    await seedLinkedInSignal("theirs", { authorProfileUrl: ROBIN_LINKEDIN });
    await seedLinkedInSignal("theirs-by-handle", { authorHandle: "robin-example" });
    await seedLinkedInSignal("member-id", {
      authorName: "ROBIN \u00C9XAMPLE",
      authorProfileUrl: "https://linkedin.com/in/ACoAAExampleRobin",
    });
    await seedLinkedInSignal("by-handle", {
      authorName: "Robin \u00E9xample",
      authorHandle: "Robin-Example-2",
    });
    await seedLinkedInSignal("no-link", { authorName: "Robin \u00E9xample" });
    await prisma.person.create({ data: { profileUrl: ROBIN, name: "robin \u00E9xample" } });

    const { names, sameNameProfiles } = await findStoredPerson(
      ROBIN_LINKEDIN,
      "robin \u00E9xample",
    );
    expect(names).toEqual(["Robin Example"]);
    expect(sameNameProfiles).toEqual([
      "https://linkedin.com/in/ACoAAExampleRobin",
      "https://linkedin.com/in/robin-example-2",
      ROBIN,
    ]);
    await expect(findStoredPerson(ROBIN_LINKEDIN, "")).resolves.toMatchObject({
      sameNameProfiles: [],
    });

    await expect(removePerson(ROBIN_LINKEDIN)).resolves.toEqual({ ...NOTHING, signals: 2 });
    await expect(storedSignalIds()).resolves.toEqual(["by-handle", "member-id", "no-link"]);
    await expect(prisma.person.count()).resolves.toBe(1);
  });

  it("removes a LinkedIn author stored earlier under only their handle", async () => {
    const handle = "Rob\u00EDn-Example";
    await seedLinkedInSignal("theirs", { authorHandle: handle });
    await seedLinkedInSignal("escaped", { authorHandle: "rob%C3%ADn-example" });
    await seedLinkedInSignal("someone-else", { authorHandle: "robin-example" });
    await seedLinkedInSignal("no-profile", { authorHandle: ".." });
    await seedLeadOf(product, "linkedin:rob\u00EDn-example");
    await seedLeadOf(product, "linkedin:robin-example");
    await seedLeadOf(product, "x:rob\u00EDn-example");
    const profileUrl = "https://linkedin.com/in/rob%c3%adn-example";
    const records = { leads: 1, people: 0, signals: 2 };

    await expect(findStoredPerson(profileUrl, "")).resolves.toMatchObject({
      names: ["Robin Example"],
      records,
      sameNameProfiles: [ROBIN_LINKEDIN],
    });
    await expect(removePerson(`https://www.linkedin.com/in/${handle}/`)).resolves.toEqual(records);

    await expect(storedSignalIds()).resolves.toEqual(["no-profile", "someone-else"]);
    await expect(storedPersonKeys()).resolves.toEqual([
      "linkedin:robin-example",
      "x:rob\u00EDn-example",
    ]);
  });

  it("removes a LinkedIn author of only a handle in any letter case, and never stores them again", async () => {
    const link = "https://www.linkedin.com/in/%C3%A9lodie-example";
    await seedLinkedInSignal("theirs", { authorHandle: "\u00C9lodie-Example" });
    await seedLinkedInSignal("escaped", { authorHandle: "@%C3%89lodie-Example" });
    await seedLinkedInSignal("someone-else", { authorHandle: "Elodie-Example" });
    await seedLeadOf(product, "linkedin:\u00E9lodie-example");
    await seedLeadOf(product, "linkedin:%c3%89lodie-example");
    await seedLeadOf(product, "linkedin:elodie-example");
    const records = { leads: 2, people: 0, signals: 2 };

    await expect(findStoredPerson(String(await removableProfileUrl(link)), "")).resolves.toEqual({
      isRemoved: false,
      linkedProfiles: [],
      names: ["Robin Example"],
      records,
      sameNameProfiles: ["https://linkedin.com/in/elodie-example"],
    });
    await expect(removePerson(link)).resolves.toEqual(records);
    await expect(storedSignalIds()).resolves.toEqual(["someone-else"]);
    await expect(storedPersonKeys()).resolves.toEqual(["linkedin:elodie-example"]);

    await expect(
      storeSignals(
        { ...query, source: "linkedin" },
        [
          newSignal("by-handle", { authorHandle: "\u00C9lodie-Example", authorProfileUrl: null }),
          newSignal("by-link", {
            authorProfileUrl: "https://www.linkedin.com/in/\u00C9lodie-Example",
          }),
        ],
        NOW,
      ),
    ).resolves.toBe(0);
  });

  it.each([
    ["escaped punctuation", "robin-%28example%29-12345", "robin-%28example%29-12345"],
    ["a needless escape", "robin%2Dexample", "robin%2dexample"],
    ["a broken escape", "robin%ff", "robin%ff"],
    ["a hidden character", "robin-example\u200B", "robin-example%e2%80%8b"],
    ["the end of a sentence", "robin-example.", "robin-example."],
    ["a second link", "robin-example https://x.com/robin", "robin-example%20https:"],
    ["the reader's own profile", "me", "me"],
  ])(
    "accepts a LinkedIn link with %s only once it is confirmed, stored or removed",
    async (_case, slug, stored) => {
      const link = `https://www.linkedin.com/in/${slug}`;
      const profileUrl = `https://linkedin.com/in/${stored}`;

      await expect(removableProfileUrl(link)).resolves.toBeNull();
      await expect(removableProfileUrl(link, async () => false)).resolves.toBeNull();
      await expect(removableProfileUrl(link, async (asked) => asked === profileUrl)).resolves.toBe(
        profileUrl,
      );
      await prisma.person.create({ data: { profileUrl } });
      await expect(removableProfileUrl(link)).resolves.toBe(profileUrl);

      await expect(removePerson(profileUrl)).resolves.toEqual({ ...NOTHING, people: 1 });
      await expect(removableProfileUrl(link)).resolves.toBe(profileUrl);
    },
  );

  it("refuses a URL that is not http or https", async () => {
    await expect(removePerson("mailto:robin@orbit.example")).rejects.toThrow("http or https");
    await expect(prisma.removedPerson.count()).resolves.toBe(0);
  });
});
