import { prisma, type Product, repositories } from "@huglead/db";
import assert from "node:assert/strict";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { QueryDescription } from "../../src/engine/fingerprint.js";
import { planSearches } from "../../src/engine/profile/plan-searches.js";
import { competitorSearches, liveOf } from "../../src/engine/profile/searches.js";
import { subscribeProduct } from "../../src/engine/subscriptions.js";
import {
  deliverQueryJobs,
  memorySource,
  resetEngine,
  seedSubscriber,
} from "../helpers/engine-source.js";

const RIVAL_PAGE = "https://linkedin.com/company/rival";
const OTHER_PAGE = "https://linkedin.com/company/other";
const ONE_COMPETITOR = { reddit: 0, x: 0, linkedin: 0, web: 0, competitor: 1, followers: 1 };

const { poll, sources } = memorySource({ source: "linkedin" });

async function withPage(productId: string, linkedinUrl: string): Promise<Product> {
  return repositories.product.update(productId, {
    competitors: [{ name: "Rival", domain: "rival.example", linkedinUrl, xHandle: null }],
  });
}

async function seedWatching(name: string, linkedinUrl: string): Promise<Product> {
  const { id } = await seedSubscriber(name);
  return withPage(id, linkedinUrl);
}

async function plan({ id }: Product): Promise<QueryDescription[]> {
  const product = await repositories.product.findById(id);
  assert(product);

  return planSearches(product, await repositories.productQuery.listByProductId(id), ONE_COMPETITOR);
}

async function watch(product: Product): Promise<void> {
  for (const search of await plan(product)) {
    await subscribeProduct({ ...search, product }, new Date(), sources);
  }
}

async function watchedPages({ id }: Product): Promise<string[]> {
  const live = liveOf(await repositories.productQuery.listByProductId(id));
  return live.flatMap(({ query: { spec } }) =>
    spec.type === "competitor" ? [spec.linkedinUrl] : [],
  );
}

function polledPages(): string[] {
  return poll.mock.calls
    .flatMap(([{ spec }]) => (spec.type === "competitor" ? [spec.linkedinUrl] : []))
    .toSorted();
}

beforeEach(async () => {
  poll.mockClear();
  await resetEngine();
});

afterAll(async () => {
  await resetEngine();
  await prisma.$disconnect();
});

describe("competitor searches of several organizations on D1 (integration)", () => {
  it.each([
    { first: RIVAL_PAGE, second: OTHER_PAGE },
    { first: OTHER_PAGE, second: RIVAL_PAGE },
  ])(
    "reads for each the page it named for the same website, $first being first",
    async ({ first, second }) => {
      const products = [await seedWatching("first", first), await seedWatching("second", second)];

      for (const product of products) {
        await watch(product);
      }

      await deliverQueryJobs(sources);

      await expect(Promise.all(products.map(watchedPages))).resolves.toEqual([[first], [second]]);
      expect(polledPages()).toEqual([OTHER_PAGE, RIVAL_PAGE]);
      await expect(Promise.all(products.map(plan))).resolves.toEqual([[], []]);
    },
  );

  it("shares one search, under the name it always had, when both named the same page", async () => {
    const products = [
      await seedWatching("first", RIVAL_PAGE),
      await seedWatching("second", RIVAL_PAGE),
    ];

    for (const product of products) {
      await watch(product);
    }

    await deliverQueryJobs(sources);

    expect(polledPages()).toEqual([RIVAL_PAGE]);
    await expect(prisma.signalQuery.findMany()).resolves.toMatchObject([
      { fingerprint: "linkedin:engaging:rival.example" },
    ]);
    await expect(Promise.all(products.map(plan))).resolves.toEqual([[], []]);
  });

  it("refuses another page's search whoever subscribes, without a plan", async () => {
    const first = await seedWatching("first", OTHER_PAGE);
    const second = await seedWatching("second", RIVAL_PAGE);

    for (const product of [first, second]) {
      for (const search of product.competitors.flatMap(competitorSearches)) {
        await subscribeProduct({ ...search, product }, new Date(), sources);
        await subscribeProduct({ ...search, product }, new Date(), sources);
      }
    }

    await expect(watchedPages(first)).resolves.toEqual([OTHER_PAGE]);
    await expect(watchedPages(second)).resolves.toEqual([RIVAL_PAGE]);
    await expect(prisma.signalQuery.count()).resolves.toBe(2);
  });

  it("moves to a corrected page instead of reading both, though there is room for one", async () => {
    const product = await seedWatching("first", OTHER_PAGE);
    await watch(product);

    await watch(await withPage(product.id, RIVAL_PAGE));

    await expect(watchedPages(product)).resolves.toEqual([RIVAL_PAGE]);
    await expect(plan(product)).resolves.toEqual([]);
  });

  it("knows an X handle however it is typed", () => {
    const competitor = { name: "Rival", domain: "rival.example", linkedinUrl: null };

    expect(competitorSearches({ ...competitor, xHandle: "RivalHQ" })).toEqual(
      competitorSearches({ ...competitor, xHandle: "rivalhq" }),
    );
  });
});
