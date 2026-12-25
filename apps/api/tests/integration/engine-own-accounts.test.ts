import { type Prisma, prisma, type Product, repositories, type SignalQuery } from "@huglead/db";
import { httpStatus, time } from "@huglead/shared/constants";
import assert from "node:assert/strict";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { engineConstants } from "../../src/engine/constants.js";
import { consumeEngineBatch } from "../../src/engine/consumer.js";
import { syncAccountsJob } from "../../src/engine/jobs/sync-accounts.job.js";
import { signalSources } from "../../src/engine/sources/registry.js";
import { subscribeProduct } from "../../src/engine/subscriptions.js";
import { env } from "../../src/env.js";
import { reportMessage } from "../../src/lib/error-reporting.js";
import { sentJobs } from "../helpers/cloudflare-workers.js";
import { batchOf, delivery } from "../helpers/engine-batch.js";
import { poll, RETRIED, storedIds } from "../helpers/engine-poll.js";
import {
  deliverQueryJobs,
  phraseQuery,
  resetEngine,
  storedQuery,
} from "../helpers/engine-source.js";
import { answerFetch, installFetchRoutes } from "../helpers/fetch-routes.js";
import {
  answerPeople,
  comment,
  commentUrl,
  daysAgo,
  person,
  postUrl,
  reaction,
  tregPage,
} from "../helpers/linkedin-answers.js";
import { seedUnpaid, subscribePaying } from "../helpers/preview.js";

vi.mock("../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/error-reporting.js")>()),
  reportError: vi.fn(),
  reportMessage: vi.fn(),
}));

type OwnAccounts = Prisma.ProductUncheckedCreateInput["ownAccounts"];

const NOW = new Date("2026-12-24T12:00:00.000Z");
const { monthlyMaxMicros, operation } = engineConstants.ownAccounts.reads;
const COMPANY_PAGE = "https://linkedin.com/company/orbit";
const PROFILE = "https://linkedin.com/in/robin";
const COMPANY = { companyLinkedinUrl: COMPANY_PAGE, confirmed: ["companyLinkedinUrl"] };
const PERSONAL = { personalLinkedinUrl: PROFILE, confirmed: ["personalLinkedinUrl"] };
const X = { companyXHandle: "Orbit_HQ", confirmed: ["companyXHandle"] };
const BOTH = { confirmed: ["companyLinkedinUrl", "companyXHandle"] };

async function seedPaying(ownAccounts: OwnAccounts): Promise<Product> {
  const product = await seedUnpaid({ ownAccounts });
  await subscribePaying(product.organizationId);
  return product;
}

async function sync({ id: productId }: Product): Promise<void> {
  await consumeEngineBatch(batchOf(delivery("sync", { type: "accounts.sync", productId })));
}

async function liveSpecs({ id: productId }: Product): Promise<unknown[]> {
  const live = await prisma.productQuery.findMany({
    where: { productId, droppedAt: null },
    include: { query: true },
  });

  return live.map(({ origin, query }) => ({ origin, kind: query.kind, spec: query.spec }));
}

async function searchOf(
  { id: productId }: Product,
  type: SignalQuery["spec"]["type"],
): Promise<SignalQuery> {
  const subscriptions = await repositories.productQuery.listByProductId(productId);
  const found = subscriptions.find(({ query }) => query.spec.type === type);
  assert.ok(found !== undefined);

  return found.query;
}

async function seedSearch(ownAccounts: OwnAccounts, type: SignalQuery["spec"]["type"]) {
  const product = await seedPaying(ownAccounts);
  await sync(product);
  sentJobs.length = 0;

  return { product, query: await searchOf(product, type) };
}

function answerPosts(kind: "company" | "profile", answer: () => Response): Request[] {
  const [endpoint, url] =
    kind === "company" ? ["company.posts", COMPANY_PAGE] : ["user.posts", PROFILE];
  const params = new URLSearchParams({ [kind]: url, page: "1" });
  return answerFetch(
    `https://treg.to/call/harvestapi.linkedin.${endpoint}?${params.toString()}`,
    answer,
  );
}

function post(id: string, author: object = {}) {
  return {
    id,
    linkedinUrl: postUrl(id),
    content: "Our spring plan is out.",
    author: { type: "company", name: "Orbit", linkedinUrl: COMPANY_PAGE, ...author },
    postedAt: { timestamp: daysAgo(3) },
    engagement: { likes: 2, comments: 1 },
  };
}

function answerMentions(start: string, answer: () => Response): Request[] {
  const params = new URLSearchParams({
    query: `(@orbit_hq OR to:orbit_hq) -from:orbit_hq ${start}`,
    type: "Latest",
  });
  return answerFetch(`https://api.socialdata.tools/twitter/search?${params.toString()}`, answer);
}

const FIRST_LOOK = `since_time:${String((NOW.getTime() - time.THIRTY_DAYS) / time.ONE_SECOND)}`;

function tweet(id: string, data: object = {}) {
  return {
    id_str: id,
    tweet_created_at: "2026-12-20T09:15:00.000000Z",
    full_text: "@orbit_hq does it work offline?",
    in_reply_to_status_id_str: null,
    in_reply_to_screen_name: null,
    user: { name: "Kim Example", screen_name: "kim_example", description: "Runs a studio" },
    ...data,
  };
}

function answerFollowers(...ids: number[]): Request[] {
  const followers = ids.map((id) => ({
    id: String(id),
    userName: `kim_${String(id)}`,
    name: "Kim Example",
    protected: false,
    description: "Runs a studio",
  }));
  return answerFetch("https://treg.to/call/getxapi.x.user.followers?userName=orbit_hq", () =>
    Response.json({ followers }, { headers: { "X-Treg-Cost-Micro": "500" } }),
  );
}

async function spend({ id: productId }: Product, costMicros: number): Promise<void> {
  await prisma.providerUsage.create({
    data: { costMicros, operation, productId, provider: "treg", units: 1 },
  });
}

async function spent({ id: productId }: Product) {
  return prisma.providerUsage.findMany({
    where: { productId },
    select: { costMicros: true, operation: true, units: true },
  });
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  env.SOCIALDATA_API_KEY = "socialdata-test-key";
  env.TREG_TOKEN = "treg-test-token";
  vi.mocked(reportMessage).mockClear();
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

describe("the searches of an organization's own accounts on D1 (integration)", () => {
  it("cover each confirmed account once, and no account that was only found", async () => {
    const product = await seedPaying({
      companyLinkedinUrl: COMPANY_PAGE,
      companyXHandle: "Orbit_HQ",
      personalLinkedinUrl: PROFILE,
      personalXHandle: "orbit_hq",
      confirmed: ["companyLinkedinUrl", "companyXHandle", "personalXHandle"],
    });

    await sync(product);
    await sync(product);

    const { id: productId } = product;
    const own = { origin: "own", kind: "engaging_own" };
    const live = await liveSpecs(product);
    expect(live).toHaveLength(4);
    expect(live).toEqual(
      expect.arrayContaining([
        { ...own, spec: { type: "own_posts", productId, linkedinUrl: COMPANY_PAGE } },
        { ...own, spec: { type: "own_page_followers", productId, linkedinUrl: COMPANY_PAGE } },
        { ...own, spec: { type: "own_mentions", productId, xHandle: "orbit_hq" } },
        { ...own, spec: { type: "own_followers", productId, xHandle: "orbit_hq" } },
      ]),
    );
    expect(sentJobs.filter(({ type }) => type === "query.poll")).toHaveLength(4);
  });

  it.each(["paying", "lapsed"])(
    "stop when a %s organization removes the account, and leave its other searches alone",
    async (state) => {
      const { product } = await seedSearch({ ...X, ...COMPANY }, "own_posts");
      await subscribeProduct(phraseQuery(product, "rival login"));
      await prisma.organizationSubscription.updateMany({
        where: { organizationId: product.organizationId },
        data: { status: state === "paying" ? "active" : "canceled" },
      });
      await prisma.product.update({ where: { id: product.id }, data: { ownAccounts: {} } });

      await sync(product);

      await expect(liveSpecs(product)).resolves.toEqual([
        expect.objectContaining({ spec: { type: "phrase", phrase: "rival login" } }),
      ]);
    },
  );

  it("wait for a product that is being rebuilt, and for nothing when it is gone", async () => {
    const product = await seedPaying({ ...X, ...COMPANY });
    await prisma.product.update({ where: { id: product.id }, data: { status: "building" } });

    await sync(product);
    await expect(liveSpecs(product)).resolves.toEqual([]);

    await prisma.product.delete({ where: { id: product.id } });
    await sync(product);
    await expect(
      syncAccountsJob({ type: "accounts.sync", productId: product.id }),
    ).resolves.toBeUndefined();
    expect(sentJobs).toEqual([]);
  });

  it.each([
    ["own_posts", { ...COMPANY, confirmed: [] }, "https://treg.to/"],
    ["own_page_followers", { ...COMPANY, confirmed: [] }, "https://treg.to/"],
    ["own_mentions", { ...X, confirmed: [] }, "https://api.socialdata.tools/"],
    ["own_followers", { ...X, confirmed: [] }, "https://treg.to/"],
  ] as const)(
    "ask no provider for %s without the account's confirmation",
    async (type, unconfirmed, provider) => {
      const { product, query } = await seedSearch({ ...X, ...COMPANY, ...BOTH }, type);
      const requests = answerFetch(provider, () => Response.json({}));

      await prisma.product.update({
        where: { id: product.id },
        data: { ownAccounts: unconfirmed },
      });
      await expect(poll(query)).resolves.toBe("acknowledged");

      expect(requests).toHaveLength(0);
      await expect(spent(product)).resolves.toEqual([]);
    },
  );

  it.each([
    ["taken back", { ownAccounts: { companyLinkedinUrl: COMPANY_PAGE } }],
    ["of a product being rebuilt", { status: "building" }],
  ] as const)("read nothing of an account that is %s", async (_case, change) => {
    const { product, query } = await seedSearch(COMPANY, "own_posts");
    const requests = answerPosts("company", () => tregPage([post("71")]));
    await prisma.product.update({ where: { id: product.id }, data: change });

    await expect(poll(query)).resolves.toBe("acknowledged");

    expect(requests).toHaveLength(0);
    await expect(spent(product)).resolves.toEqual([]);
  });
});

describe("posts on own LinkedIn accounts on D1 (integration)", () => {
  it("make a signal of everyone who commented or reacted, except the author", async () => {
    const { product, query } = await seedSearch(PERSONAL, "own_posts");
    const author = person("Robin", { linkedinUrl: PROFILE });
    answerPosts("profile", () =>
      tregPage([post("71", { type: "profile", name: "Robin", profileId: author.id })]),
    );
    answerPeople("comments", "71", () =>
      tregPage([
        comment("c1", person("Kim")),
        comment("c2", { ...author, author: true }, { commentary: "Thanks!" }),
      ]),
    );
    answerPeople("reactions", "71", () =>
      tregPage([reaction(person("Sam")), reaction(author), reaction(person("Kim"))]),
    );

    await expect(poll(query)).resolves.toBe("acknowledged");

    const quote = "Your post: Our spring plan is out.";
    await expect(prisma.signal.findMany({ orderBy: { externalId: "asc" } })).resolves.toMatchObject(
      [
        {
          externalId: `comment:c1:own:${product.id}`,
          kind: "engaging_own",
          source: "linkedin",
          text: `Commented on your LinkedIn post\n\nWe just moved away from this.\n\n${quote}`,
          url: commentUrl("c1"),
        },
        {
          externalId: `reaction:71:ACoAAExampleSam:own:${product.id}`,
          kind: "engaging_own",
          text: `Reacted to your LinkedIn post\n\n${quote}`,
          url: postUrl("71"),
        },
      ],
    );
    await expect(spent(product)).resolves.toEqual(
      Array.from({ length: 3 }, () => ({ costMicros: 4000, operation, units: 1 })),
    );
  });

  it("are not read at all once the month's ceiling is reached", async () => {
    const { product, query } = await seedSearch(COMPANY, "own_posts");
    await spend(product, monthlyMaxMicros);
    const pages = answerPosts("company", () => tregPage([post("71")]));

    await expect(poll(query)).resolves.toBe("acknowledged");

    expect(pages).toHaveLength(0);
    await expect(storedQuery(query)).resolves.toMatchObject({ cursor: null, failureCount: 0 });
  });

  it("are read without an error only as far as the month's ceiling allows", async () => {
    const { product, query } = await seedSearch(COMPANY, "own_posts");
    await spend(await seedPaying({}), monthlyMaxMicros);
    await spend(product, monthlyMaxMicros - 8000);
    const pages = answerPosts("company", () => tregPage([post("71")]));
    const comments = answerPeople("comments", "71", () => tregPage([]));

    await expect(poll(query)).resolves.toBe("acknowledged");

    expect(pages).toHaveLength(1);
    expect(pages[0]?.headers.get("x-treg-route-max-cost")).toBe("0.005");
    expect(comments).toHaveLength(0);
    await expect(storedQuery(query)).resolves.toMatchObject({ cursor: null, failureCount: 0 });
  });

  it.each([
    { engagement: { comments: 0, likes: 0 }, read: [0, 0] },
    { engagement: { comments: 0, likes: 2 }, read: [0, 1] },
    { engagement: { comments: 1, likes: 0 }, read: [1, 0] },
  ])("are asked only for the people a post has: $engagement", async ({ engagement, read }) => {
    const { query } = await seedSearch(COMPANY, "own_posts");
    answerPosts("company", () => tregPage([{ ...post("71"), engagement }]));
    const comments = answerPeople("comments", "71", () => tregPage([]));
    const reactions = answerPeople("reactions", "71", () => tregPage([]));

    await expect(poll(query)).resolves.toBe("acknowledged");

    expect([comments.length, reactions.length]).toEqual(read);
  });

  it("start no job that could be collected", async () => {
    const { product, query } = await seedSearch(COMPANY, "own_posts");
    sentJobs.push({ type: "query.collect", queryId: query.id, externalRunId: "job-1" });

    await deliverQueryJobs(signalSources);

    await expect(spent(product)).resolves.toEqual([]);
    expect(reportMessage).toHaveBeenCalledOnce();
  });

  it("keep the comments paid for when the ceiling refuses the reactions", async () => {
    const { product, query } = await seedSearch(COMPANY, "own_posts");
    await spend(product, monthlyMaxMicros - 10_000);
    const published = post("71");
    answerPosts("company", () => tregPage([published]));
    answerPeople("comments", "71", () => tregPage([comment("c1", person("Kim"))]));
    const reactions = answerPeople("reactions", "71", () => tregPage([]));

    await expect(poll(query)).resolves.toBe("acknowledged");

    expect(reactions).toHaveLength(0);
    await expect(storedIds()).resolves.toEqual([`comment:c1:own:${product.id}`]);
    await expect(storedQuery(query)).resolves.toMatchObject({
      cursor: new Date(published.postedAt.timestamp).toISOString(),
    });
  });

  it("hold no signal when LinkedIn hides them on request", async () => {
    const { query } = await seedSearch(PERSONAL, "own_posts");
    answerPosts("profile", () =>
      Response.json({}, { status: httpStatus.UNAVAILABLE_FOR_LEGAL_REASONS }),
    );

    await expect(poll(query)).resolves.toBe("acknowledged");
    await expect(storedQuery(query)).resolves.toMatchObject({ failureCount: 0 });
  });
});

describe("own X accounts on D1 (integration)", () => {
  it("are searched from the start until a first mention is found, whatever was skipped", async () => {
    const { product, query } = await seedSearch(X, "own_mentions");
    await spend(product, monthlyMaxMicros);
    await expect(poll(query)).resolves.toBe("acknowledged");
    await prisma.providerUsage.deleteMany({ where: { productId: product.id } });
    const searches = answerMentions(FIRST_LOOK, () => Response.json({ tweets: [tweet("101")] }));

    await expect(poll(query)).resolves.toBe("acknowledged");

    expect(searches).toHaveLength(1);
    await expect(storedIds()).resolves.toHaveLength(1);
  });

  it("turn replies and mentions into signals that say which it was, each once", async () => {
    const { product, query } = await seedSearch(X, "own_mentions");
    answerMentions(FIRST_LOOK, () =>
      Response.json({
        next_cursor: "page-2",
        tweets: [
          tweet("104", { full_text: "No handle in here" }),
          tweet("103", { full_text: "@orbit_hq2 is someone else" }),
          tweet("102", {
            full_text: "Works well",
            in_reply_to_status_id_str: "90",
            in_reply_to_screen_name: "Orbit_HQ",
          }),
          tweet("101"),
        ],
      }),
    );

    await expect(poll(query)).resolves.toBe("acknowledged");

    await expect(prisma.signal.findMany({ orderBy: { externalId: "asc" } })).resolves.toMatchObject(
      [
        {
          externalId: `mention:orbit_hq:101:own:${product.id}`,
          kind: "engaging_own",
          source: "x",
          text: "Mentioned @orbit_hq on X\n\n@orbit_hq does it work offline?",
          url: "https://x.com/kim_example/status/101",
        },
        {
          externalId: `reply:orbit_hq:102:own:${product.id}`,
          text: "Replied to @orbit_hq on X\n\nWorks well",
        },
      ],
    );
    await expect(spent(product)).resolves.toEqual([{ costMicros: 800, operation, units: 4 }]);

    const later = answerMentions("since_id:104", () => Response.json({ tweets: [] }));
    await expect(poll(query)).resolves.toBe("acknowledged");
    expect(later).toHaveLength(1);
    await expect(storedQuery(query)).resolves.toMatchObject({ cursor: "104" });
  });

  it.each([
    ["counts a read of unknown outcome at its highest price", new Error("timeout"), 10_000],
    [
      "counts nothing for a refused read",
      Response.json({}, { status: httpStatus.INTERNAL_SERVER_ERROR }),
      0,
    ],
  ])("%s", async (_case, answer, costMicros) => {
    const { product, query } = await seedSearch(X, "own_mentions");
    answerMentions(FIRST_LOOK, () => {
      if (answer instanceof Error) {
        throw answer;
      }

      return answer;
    });

    await expect(poll(query)).resolves.toEqual(RETRIED);

    await expect(spent(product)).resolves.toEqual([{ costMicros, operation, units: 0 }]);
  });

  it("read nothing more in a month that has reached the ceiling", async () => {
    const { product, query } = await seedSearch(X, "own_mentions");
    await spend(product, monthlyMaxMicros - 9999);
    const requests = answerMentions(FIRST_LOOK, () => Response.json({ tweets: [tweet("101")] }));

    await expect(poll(query)).resolves.toBe("acknowledged");
    expect(requests).toHaveLength(0);
  });

  it("read no new followers without a key, and count nothing", async () => {
    const { product, query } = await seedSearch(X, "own_followers");
    env.TREG_TOKEN = undefined;

    await expect(poll(query)).resolves.toBe("acknowledged");

    await expect(spent(product)).resolves.toEqual([]);
    await expect(storedQuery(query)).resolves.toMatchObject({ cursor: null, failureCount: 0 });
  });

  it("read no new followers once the month's ceiling is reached", async () => {
    const { product, query } = await seedSearch(X, "own_followers");
    await spend(product, monthlyMaxMicros);
    const requests = answerFollowers(101);

    await expect(poll(query)).resolves.toBe("acknowledged");

    expect(requests).toHaveLength(0);
    await expect(storedQuery(query)).resolves.toMatchObject({ cursor: null, failureCount: 0 });
  });

  it("remember who follows at the first read, then find the new followers", async () => {
    const { product, query } = await seedSearch(X, "own_followers");
    answerFollowers(102, 101);
    await expect(poll(query)).resolves.toBe("acknowledged");
    await expect(storedIds()).resolves.toEqual([]);

    vi.setSystemTime(NOW.getTime() + time.ONE_DAY);
    answerFollowers(103, 102, 101);
    await expect(poll(query)).resolves.toBe("acknowledged");

    await expect(prisma.signal.findMany()).resolves.toMatchObject([
      {
        externalId: `follow:orbit_hq:103:own:${product.id}`,
        kind: "engaging_own",
        text: "Started following @orbit_hq on X",
        url: "https://x.com/kim_103",
      },
    ]);
  });
});
