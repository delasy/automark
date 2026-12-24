import { prisma, repositories, type SignalQuery } from "@huglead/db";
import { httpStatus, time } from "@huglead/shared/constants";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { profileHash } from "../../src/engine/person.js";
import { env } from "../../src/env.js";
import { poll, pollTimes, RETRIED, storedIds, subscribeTo } from "../helpers/engine-poll.js";
import { resetEngine, storedQuery } from "../helpers/engine-source.js";
import { answerFetch, installFetchRoutes } from "../helpers/fetch-routes.js";

const { mockReportError } = vi.hoisted(() => ({ mockReportError: vi.fn() }));

vi.mock("../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/error-reporting.js")>()),
  reportError: mockReportError,
  reportMessage: vi.fn(),
}));

const NOW = new Date("2026-12-24T12:00:00.000Z");
const PAGE_URL = "https://www.linkedin.com/company/orbit-example";
const CONTENT = "Orbit now plans your week.";

type PeopleList = "comments" | "reactions";

function daysAgo(days: number): number {
  return NOW.getTime() - days * time.ONE_DAY;
}

function postUrl(id: string): string {
  return `https://www.linkedin.com/posts/orbit-example_week-activity-${id}-AbCd`;
}

function commentUrl(id: string): string {
  return `https://www.linkedin.com/feed/update/urn:li:activity:71?commentUrn=${id}`;
}

function post(id: string, publishedAt: number, data: object = {}) {
  return {
    id,
    linkedinUrl: postUrl(id),
    content: CONTENT,
    author: { type: "company", name: "Orbit", linkedinUrl: PAGE_URL },
    postedAt: { timestamp: publishedAt },
    engagement: { likes: 12, comments: 3 },
    ...data,
  };
}

function person(name: string, data: object = {}) {
  return {
    id: `ACoAAExample${name}`,
    name: `${name} Example`,
    linkedinUrl: `https://www.linkedin.com/in/${name}-example`,
    position: "Operations lead at Example Works",
    ...data,
  };
}

function comment(id: string, actor: object, data: object = {}) {
  return {
    id,
    linkedinUrl: commentUrl(id),
    commentary: "We just moved away from this.",
    createdAtTimestamp: daysAgo(2),
    actor: { type: "profile", author: false, ...actor },
    ...data,
  };
}

function reaction(actor: object) {
  return { id: "urn:li:fsd_reaction:example", reactionType: "LIKE", actor };
}

function tregPage(elements: object[]): Response {
  return Response.json(
    { elements, status: httpStatus.OK },
    { headers: { "X-Treg-Cost-Micro": "4000" } },
  );
}

function replayedPage(elements: object[]): Response {
  return Response.json(
    { elements, status: httpStatus.OK },
    {
      headers: {
        "X-Treg-Cost-Micro": "0",
        "X-Treg-Idempotent-Replay": "true",
        "X-Treg-Original-Cost-Micro": "4000",
      },
    },
  );
}

function outage(): Response {
  return Response.json({}, { status: httpStatus.BAD_GATEWAY });
}

function answerPosts(answer: () => Response, company = PAGE_URL): Request[] {
  const params = new URLSearchParams({ company, page: "1" });
  return answerFetch(
    `https://treg.to/call/harvestapi.linkedin.company.posts?${params.toString()}`,
    answer,
  );
}

function answerPeople(list: PeopleList, id: string, answer: () => Response): Request[] {
  const params = new URLSearchParams({
    post: postUrl(id),
    ...(list === "comments" && { sortBy: "date" }),
    page: "1",
  });
  return answerFetch(
    `https://treg.to/call/harvestapi.linkedin.post.${list}?${params.toString()}`,
    answer,
  );
}

function answerPost(id: string): Request[][] {
  return [
    answerPeople("comments", id, () => tregPage([comment(`c${id}`, person("Kim"))])),
    answerPeople("reactions", id, () => tregPage([reaction(person("Sam"))])),
  ];
}

function answerActor(actor: string, maxCostUsd: string, items: object[]): Request[] {
  return answerFetch(
    `https://api.apify.com/v2/actors/harvestapi~${actor}/run-sync-get-dataset-items?timeout=90&maxTotalChargeUsd=${maxCostUsd}`,
    () => Response.json(items, { status: httpStatus.CREATED }),
  );
}

async function subscribeCompetitor(linkedinUrl = PAGE_URL): Promise<SignalQuery> {
  return subscribeTo("linkedin", { type: "competitor", domain: "orbit.example", linkedinUrl });
}

function keysOf(requests: readonly Request[]): (string | null)[] {
  return requests.map(({ headers }) => headers.get("idempotency-key"));
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  mockReportError.mockClear();
  env.TREG_TOKEN = "treg-test-token";
  env.APIFY_TOKEN = "apify-test-token";
  await resetEngine();
  installFetchRoutes();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

afterAll(async () => {
  await resetEngine();
  await prisma.$disconnect();
});

describe("polling a competitor's LinkedIn posts on D1 (integration)", () => {
  it("stores one signal per person who commented on or reacted to a post", async () => {
    const query = await subscribeCompetitor();
    const { nextRunAt } = await storedQuery(query);
    const longContent = `${"a".repeat(499)}\u{1F680} and more`;
    answerPosts(() => tregPage([post("71", daysAgo(3), { content: longContent })]));
    const comments = answerPeople("comments", "71", () =>
      tregPage([
        comment("c2", person("Kim"), { commentary: "Still slow.", createdAtTimestamp: daysAgo(1) }),
        comment("c1", person("Kim")),
        comment("c3", { name: "Orbit", linkedinUrl: PAGE_URL, author: true }),
        comment("c4", person("Works", { linkedinUrl: "https://www.linkedin.com/company/works" })),
        comment("c5", person("Lee", { linkedinUrl: null })),
      ]),
    );
    const reactions = answerPeople("reactions", "71", () =>
      tregPage([
        reaction(person("Kim", { linkedinUrl: "https://www.linkedin.com/in/ACoAAExampleKim" })),
        reaction(person("Sam", { linkedinUrl: "https://www.linkedin.com/in/ACoAAExampleSam" })),
        reaction(person("Ash", { name: "" })),
      ]),
    );

    await expect(poll(query)).resolves.toBe("acknowledged");

    const quote = `a post by Orbit: ${"a".repeat(499)}`;
    await expect(prisma.signal.findMany({ orderBy: { externalId: "asc" } })).resolves.toMatchObject(
      [
        {
          externalId: "comment:c1",
          source: "linkedin",
          kind: "engaging",
          url: commentUrl("c1"),
          authorName: "Kim Example",
          authorHandle: null,
          authorProfileUrl: "https://linkedin.com/in/kim-example",
          authorMemberUrl: "https://linkedin.com/in/ACoAAExampleKim",
          authorHeadline: "Operations lead at Example Works",
          companyName: null,
          companyDomain: null,
          text: `We just moved away from this.\n\nOn ${quote}`,
          parentUrl: postUrl("71"),
          postedAt: new Date(daysAgo(2)),
        },
        {
          externalId: "reaction:71:ACoAAExampleSam",
          kind: "engaging",
          url: postUrl("71"),
          authorName: "Sam Example",
          authorProfileUrl: "https://linkedin.com/in/ACoAAExampleSam",
          authorMemberUrl: "https://linkedin.com/in/ACoAAExampleSam",
          text: `Reacted (LIKE) to ${quote}`,
          parentUrl: postUrl("71"),
          postedAt: new Date(daysAgo(3)),
        },
      ],
    );
    const keyStart = `${query.id}:${String(nextRunAt.getTime())}:harvestapi.linkedin.post`;
    expect(keysOf(comments)).toEqual([`${keyStart}.comments:71`]);
    expect(keysOf(reactions)).toEqual([`${keyStart}.reactions:71`]);
    expect(reactions[0]?.headers.get("x-treg-route-max-cost")).toBe("0.005");
    await expect(
      prisma.providerUsage.findMany({ orderBy: { operation: "asc" } }),
    ).resolves.toMatchObject(
      ["company.posts", "post.comments", "post.reactions"].map((name) => ({
        queryId: query.id,
        provider: "treg",
        operation: `harvestapi.linkedin.${name}`,
        units: 1,
        costMicros: 4000,
      })),
    );
  });

  it("reads each post once, when it is two days old", async () => {
    const query = await subscribeCompetitor();
    answerPosts(() =>
      tregPage([
        post("75", daysAgo(2) + 1, { repostedBy: null }),
        post("74", daysAgo(4), { repostedBy: { name: "Orbit" } }),
        post("73", daysAgo(2), { content: null, engagement: { likes: 1, comments: 0 } }),
        post("72", daysAgo(7), { engagement: { likes: 0 } }),
        post("71", daysAgo(7) - 1),
      ]),
    );
    const [, reactions73 = []] = answerPost("73");
    const [comments72 = []] = answerPost("72");

    await expect(poll(query)).resolves.toBe("acknowledged");
    await expect(storedIds()).resolves.toEqual(["comment:c72", "reaction:73:ACoAAExampleSam"]);
    await expect(prisma.providerUsage.count()).resolves.toBe(3);
    await expect(storedQuery(query)).resolves.toMatchObject({
      cursor: new Date(daysAgo(2)).toISOString(),
    });

    vi.setSystemTime(NOW.getTime() + 1);
    const later = answerPost("75");
    await expect(poll(query)).resolves.toBe("acknowledged");
    expect(later.map((requests) => requests.length)).toEqual([1, 1]);
    expect([...reactions73, ...comments72]).toHaveLength(2);

    await expect(poll(query)).resolves.toBe("acknowledged");
    expect(later.map((requests) => requests.length)).toEqual([1, 1]);
    await expect(storedQuery(query)).resolves.toMatchObject({
      cursor: new Date(daysAgo(2) + 1).toISOString(),
      runCount: 3,
    });
  });

  it("keeps the posts read before a failure, and starts the next poll at the failed one", async () => {
    const query = await subscribeCompetitor();
    answerPosts(() =>
      tregPage(["71", "72", "73", "74"].map((id, index) => post(id, daysAgo(6 - index)))),
    );
    const [comments71 = []] = answerPost("71");
    answerPeople("comments", "72", () => Response.json({ status: httpStatus.NOT_FOUND }));
    answerPeople("reactions", "72", () =>
      Response.json({}, { status: httpStatus.UNAVAILABLE_FOR_LEGAL_REASONS }),
    );
    answerPost("73");
    answerPeople("reactions", "73", outage);
    const [comments74 = []] = answerPost("74");

    await expect(poll(query)).resolves.toBe("acknowledged");

    await expect(storedIds()).resolves.toEqual(["comment:c71", "reaction:71:ACoAAExampleSam"]);
    await expect(storedQuery(query)).resolves.toMatchObject({
      cursor: new Date(daysAgo(5)).toISOString(),
      failureCount: 0,
    });
    expect(comments74).toHaveLength(0);
    expect(mockReportError).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ status: httpStatus.BAD_GATEWAY }),
      { extra: { phase: "linkedin_next_post", queryId: query.id, finishedPosts: 2 } },
    );

    answerPost("73");
    await expect(poll(query)).resolves.toBe("acknowledged");
    expect(comments71).toHaveLength(1);
    await expect(storedIds()).resolves.toEqual([
      "comment:c71",
      "comment:c73",
      "comment:c74",
      "reaction:71:ACoAAExampleSam",
      "reaction:73:ACoAAExampleSam",
      "reaction:74:ACoAAExampleSam",
    ]);
  });

  it("reads past a post whose people all hide who they are", async () => {
    const query = await subscribeCompetitor();
    answerPosts(() => tregPage([post("71", daysAgo(4)), post("72", daysAgo(3))]));
    answerPeople("comments", "71", () =>
      tregPage([comment("c71", { id: "", name: "LinkedIn Member", linkedinUrl: null })]),
    );
    answerPeople("reactions", "71", () =>
      tregPage([{ id: "urn:li:fsd_reaction:example", reactionType: "LIKE", actor: null }]),
    );
    answerPost("72");

    await expect(poll(query)).resolves.toBe("acknowledged");

    await expect(storedIds()).resolves.toEqual(["comment:c72", "reaction:72:ACoAAExampleSam"]);
    await expect(storedQuery(query)).resolves.toMatchObject({
      cursor: new Date(daysAgo(3)).toISOString(),
    });
    expect(mockReportError).not.toHaveBeenCalled();
  });

  it("repeats a delivery with the same keys, reading at most ten posts", async () => {
    const query = await subscribeCompetitor();
    await prisma.signalQuery.update({ where: { id: query.id }, data: { cursor: "page-9" } });
    const ids = Array.from({ length: 11 }, (_, index) => String(80 - index));
    const pages = answerPosts(() =>
      tregPage(ids.map((id, index) => post(id, daysAgo(3) - index * time.ONE_HOUR))),
    );
    const people = ids.flatMap(answerPost);
    answerPeople("comments", "70", outage);

    await expect(poll(query)).resolves.toEqual(RETRIED);
    await expect(storedQuery(query)).resolves.toMatchObject({ cursor: "page-9", lastRunAt: null });

    people.push(...answerPost("70"));
    await expect(poll(query)).resolves.toBe("acknowledged");
    const firstKeys = keysOf(people.flat());
    expect(firstKeys).toHaveLength(20);
    await expect(storedIds()).resolves.not.toContain("comment:c80");

    await prisma.signalQuery.update({ where: { id: query.id }, data: { cursor: null } });
    await expect(poll(query)).resolves.toBe("acknowledged");
    expect(new Set(keysOf(people.flat()))).toEqual(new Set(firstKeys));
    expect(people.flat()).toHaveLength(40);
    expect(new Set(keysOf(pages)).size).toBe(1);
  });
});

describe("a competitor's LinkedIn posts without treg on D1 (integration)", () => {
  it("reads three posts a poll through Apify, with at most 50 people in each list", async () => {
    const query = await subscribeCompetitor();
    await repositories.providerHealth.suspend({
      now: NOW,
      provider: "treg",
      until: new Date(NOW.getTime() + time.ONE_HOUR),
    });
    const pages = answerActor(
      "linkedin-company-posts",
      "0.05",
      ["71", "72", "73", "74"].map((id, index) => post(id, daysAgo(6 - index))),
    );
    const comments = answerActor("linkedin-post-comments", "0.11", [comment("c1", person("Kim"))]);
    const reactions = answerActor("linkedin-post-reactions", "0.11", [reaction(person("Sam"))]);

    await expect(poll(query)).resolves.toBe("acknowledged");

    await expect(pages[0]?.json()).resolves.toEqual({
      targetUrls: [PAGE_URL],
      maxPosts: 20,
      postedLimit: "week",
      includeReposts: false,
    });
    await expect(Promise.all(comments.map(async (request) => request.json()))).resolves.toEqual(
      ["71", "72", "73"].map((id) => ({
        posts: [postUrl(id)],
        maxItems: 50,
        scrapeReplies: false,
        profileScraperMode: "short",
      })),
    );
    await expect(Promise.all(reactions.map(async (request) => request.json()))).resolves.toEqual(
      ["71", "72", "73"].map((id) => ({
        posts: [postUrl(id)],
        maxItems: 50,
        profileScraperMode: "short",
      })),
    );
    await expect(storedQuery(query)).resolves.toMatchObject({
      cursor: new Date(daysAgo(4)).toISOString(),
    });

    await expect(poll(query)).resolves.toBe("acknowledged");
    expect(comments).toHaveLength(4);
    await expect(storedIds()).resolves.toEqual([
      "comment:c1",
      "reaction:71:ACoAAExampleSam",
      "reaction:72:ACoAAExampleSam",
      "reaction:73:ACoAAExampleSam",
      "reaction:74:ACoAAExampleSam",
    ]);
  });

  it("moves to Apify when only the comments are down, though treg replays the posts it sold", async () => {
    const query = await subscribeCompetitor();
    const posts = [post("71", daysAgo(3))];
    const pages = answerPosts(() => (pages.length === 1 ? tregPage(posts) : replayedPage(posts)));
    const comments = answerPeople("comments", "71", outage);
    answerActor("linkedin-post-comments", "0.11", [comment("c1", person("Kim"))]);
    answerActor("linkedin-post-reactions", "0.11", [reaction(person("Sam"))]);

    await expect(pollTimes(3, query)).resolves.toEqual([RETRIED, RETRIED, "acknowledged"]);

    expect(comments).toHaveLength(3);
    await expect(storedIds()).resolves.toEqual(["comment:c1", "reaction:71:ACoAAExampleSam"]);
    await expect(repositories.providerHealth.find("treg")).resolves.toMatchObject({
      suspendedUntil: new Date(NOW.getTime() + time.ONE_HOUR),
    });
  });

  it("opts a person out when treg refuses their profile, and asks nobody about them again", async () => {
    const profile = "https://www.linkedin.com/in/ACoAAExampleRobin";
    const query = await subscribeCompetitor(profile);
    const refused = answerPosts(
      () =>
        Response.json(
          { detail: { error: "opted_out" } },
          {
            status: httpStatus.UNAVAILABLE_FOR_LEGAL_REASONS,
            headers: { "X-Treg-Error": "1" },
          },
        ),
      profile,
    );

    await expect(poll(query)).resolves.toBe("acknowledged");
    const hash = profileHash("https://linkedin.com/in/ACoAAExampleRobin");
    await expect(repositories.removedPerson.findExisting([hash])).resolves.toEqual(new Set([hash]));

    await repositories.providerHealth.suspend({
      now: NOW,
      provider: "treg",
      until: new Date(NOW.getTime() + time.ONE_HOUR),
    });
    const backup = answerActor("linkedin-company-posts", "0.05", []);
    await expect(poll(query)).resolves.toBe("acknowledged");
    expect(refused).toHaveLength(1);
    expect(backup).toHaveLength(0);
  });
});
