import { prisma, repositories } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { dispatchDueQueries } from "../../src/engine/dispatcher.js";
import { storeSignals } from "../../src/engine/signals.js";
import type { SignalSources } from "../../src/engine/sources/registry.js";
import { subscribeProduct } from "../../src/engine/subscriptions.js";
import { failNextSend, sentJobs } from "../helpers/cloudflare-workers.js";
import { outcomes } from "../helpers/engine-batch.js";
import {
  deliverQueryJobs,
  gradeJobsOf,
  memorySource,
  newSignal,
  phraseQuery,
  pollResult,
  resetEngine,
  seedSubscriber,
  storedQuery,
} from "../helpers/engine-source.js";

const { mockReportError } = vi.hoisted(() => ({ mockReportError: vi.fn() }));

vi.mock("../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/error-reporting.js")>()),
  reportError: mockReportError,
}));

const NOW = new Date();
const NEXT_RUN = new Date(NOW.getTime() + 3 * time.ONE_HOUR);

async function tick(now: Date, sources: SignalSources): Promise<void> {
  await dispatchDueQueries(now, sources);
  await deliverQueryJobs(sources);
}

beforeEach(async () => {
  mockReportError.mockClear();
  await resetEngine();
});

afterAll(async () => {
  await resetEngine();
  await prisma.$disconnect();
});

describe("signal fan-out on D1 (integration)", () => {
  it("gives each subscribed product one grade job per new signal, once", async () => {
    const { poll, sources } = memorySource();
    const [a, b, c] = [newSignal("a"), newSignal("b"), newSignal("c")];
    poll
      .mockResolvedValueOnce(pollResult([a, b], "cursor-1"))
      .mockResolvedValueOnce(pollResult([b, c], "cursor-2"));
    const first = await seedSubscriber("first");
    const second = await seedSubscriber("second");

    const created = await subscribeProduct(
      phraseQuery(first, "alternative to Orbit"),
      NOW,
      sources,
    );
    const reused = await subscribeProduct(
      phraseQuery(second, "Orbit: alternative to?"),
      NOW,
      sources,
    );
    expect(created.created).toBe(true);
    expect(reused).toMatchObject({ created: false, query: { id: created.query.id } });

    await tick(NOW, sources);
    await expect(gradeJobsOf(first)).resolves.toEqual([["a", "b"]]);
    await expect(gradeJobsOf(second)).resolves.toEqual([["a", "b"]]);

    await tick(NEXT_RUN, sources);
    await tick(NEXT_RUN, sources);
    await expect(gradeJobsOf(first)).resolves.toEqual([["a", "b"], ["c"]]);
    await expect(gradeJobsOf(second)).resolves.toEqual([["a", "b"], ["c"]]);

    const third = await seedSubscriber("third");
    await subscribeProduct(phraseQuery(third, "alternative to Orbit"), NEXT_RUN, sources);
    await tick(NEXT_RUN, sources);
    await expect(gradeJobsOf(third)).resolves.toEqual([["a", "b", "c"]]);

    expect(poll).toHaveBeenCalledTimes(2);
    expect(sentJobs).toHaveLength(5);
    expect(mockReportError).not.toHaveBeenCalled();
    await expect(storedQuery(created.query)).resolves.toMatchObject({
      cursor: "cursor-2",
      runCount: 2,
      signalCount: 3,
    });
  });

  it("cuts 45 new signals into grade jobs of 20, 20 and 5 for each product", async () => {
    const { poll, sources } = memorySource();
    poll.mockResolvedValueOnce(
      pollResult(Array.from({ length: 45 }, (_, index) => newSignal(`post-${String(index)}`))),
    );
    const products = [await seedSubscriber("first"), await seedSubscriber("second")];

    for (const product of products) {
      await subscribeProduct(phraseQuery(product, "orbit pricing"), NOW, sources);
    }

    await deliverQueryJobs(sources);

    for (const product of products) {
      const jobs = await gradeJobsOf(product);
      expect(jobs.map((ids) => ids.length)).toEqual([20, 20, 5]);
      expect(new Set(jobs.flat()).size).toBe(45);
    }
  });

  it("grades an existing query's signals of the last 30 days for a new subscriber, once", async () => {
    const { poll, sources } = memorySource();
    const first = await seedSubscriber("first");
    const { query } = await subscribeProduct(phraseQuery(first, "orbit crashes"), NOW, sources);
    const daysAgo = (days: number) => new Date(NOW.getTime() - days * time.ONE_DAY);
    await storeSignals(query, [newSignal("old", { postedAt: daysAgo(31) })], daysAgo(10));
    await storeSignals(query, [newSignal("recent", { postedAt: daysAgo(29) })], daysAgo(10));

    const late = await seedSubscriber("late");
    await subscribeProduct(phraseQuery(late, "orbit crashes"), NOW, sources);
    await subscribeProduct(phraseQuery(late, "orbit crashes"), NOW, sources);

    await expect(gradeJobsOf(first)).resolves.toEqual([["old"], ["recent"]]);
    await expect(gradeJobsOf(late)).resolves.toEqual([["recent"]]);
    expect(poll).not.toHaveBeenCalled();
  });

  it("sends the grade jobs a failed run left behind, without losing or repeating one", async () => {
    const { poll, sources } = memorySource();
    poll.mockResolvedValue(pollResult([newSignal("a")], "cursor-1"));
    const product = await seedSubscriber("first");
    const { query } = await subscribeProduct(phraseQuery(product, "orbit is slow"), NOW, sources);
    const failure = new Error("queue unavailable");

    failNextSend(failure);
    await deliverQueryJobs(sources);

    expect([...outcomes.values()]).toEqual([{ retryAfterSeconds: 30 }]);
    expect(mockReportError).toHaveBeenCalledExactlyOnceWith(failure, expect.anything());
    await expect(gradeJobsOf(product)).resolves.toEqual([]);
    await expect(storedQuery(query)).resolves.toMatchObject({ cursor: null, failureCount: 1 });

    await tick(NEXT_RUN, sources);

    await expect(gradeJobsOf(product)).resolves.toEqual([["a"]]);
    await expect(storedQuery(query)).resolves.toMatchObject({
      cursor: "cursor-1",
      failureCount: 0,
    });
  });

  it("polls a stopped query at once when a product subscribes to it again", async () => {
    const { sources } = memorySource();
    const product = await seedSubscriber("first");
    const input = phraseQuery(product, "orbit export");
    const { query } = await subscribeProduct(input, NOW, sources);
    await deliverQueryJobs(sources);
    await repositories.productQuery.drop({ now: NOW, productId: product.id, queryId: query.id });
    await tick(NEXT_RUN, sources);
    await expect(storedQuery(query)).resolves.toMatchObject({ status: "stopped" });

    const again = await subscribeProduct(input, NEXT_RUN, sources);

    expect(again).toMatchObject({ created: false, query: { id: query.id, status: "active" } });
    expect(sentJobs).toEqual([{ type: "query.poll", queryId: query.id }]);
  });
});
