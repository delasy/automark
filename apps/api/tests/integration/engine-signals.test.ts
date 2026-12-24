import { prisma, repositories, type SignalQuery } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { removePerson } from "../../src/engine/person.js";
import { storeSignals } from "../../src/engine/signals.js";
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
  it("drops signals older than 14 days or without a web link", async () => {
    const age = 2 * time.ONE_WEEK;
    const inserted = await storeSignals(
      query,
      [
        newSignal("just-in-time", { postedAt: new Date(NOW.getTime() - age) }),
        newSignal("too-old", { postedAt: new Date(NOW.getTime() - age - 1) }),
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
        teamId: product.teamId,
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

  it("refuses a URL that is not http or https", async () => {
    await expect(removePerson("mailto:robin@orbit.example")).rejects.toThrow("http or https");
    await expect(prisma.removedPerson.count()).resolves.toBe(0);
  });
});
