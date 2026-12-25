import { prisma, repositories, type SignalQuery } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { engineConstants } from "../../src/engine/constants.js";
import { consumeEngineBatch } from "../../src/engine/consumer.js";
import { dispatchDueQueries, dispatchQueries } from "../../src/engine/dispatcher.js";
import { enqueue } from "../../src/engine/enqueue.js";
import { pollQueryJob } from "../../src/engine/jobs/run-query.job.js";
import type { SignalSourceAdapter } from "../../src/engine/sources/adapter.js";
import {
  createSignalSources,
  signalSources,
  type SignalSources,
} from "../../src/engine/sources/registry.js";
import { subscribeProduct } from "../../src/engine/subscriptions.js";
import { VendorError } from "../../src/engine/vendor-error.js";
import { failNextSend, sentJobs } from "../helpers/cloudflare-workers.js";
import { batchOf, delivery, outcomes } from "../helpers/engine-batch.js";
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

const { mockReportError, mockReportMessage } = vi.hoisted(() => ({
  mockReportError: vi.fn(),
  mockReportMessage: vi.fn(),
}));

vi.mock("../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/error-reporting.js")>()),
  reportError: mockReportError,
  reportMessage: mockReportMessage,
}));

const NOW = new Date();
const NEXT_RUN = new Date(NOW.getTime() + 3 * time.ONE_HOUR);

async function subscribed(phrase: string, sources: SignalSources): Promise<SignalQuery> {
  const product = await seedSubscriber("subscriber");
  const { query } = await subscribeProduct(phraseQuery(product, phrase), NOW, sources);

  return query;
}

async function dropSubscribers({ id }: SignalQuery): Promise<void> {
  await prisma.productQuery.updateMany({ where: { queryId: id }, data: { droppedAt: NOW } });
}

function pollOf({ id }: SignalQuery) {
  return { type: "query.poll", queryId: id };
}

beforeEach(async () => {
  mockReportError.mockClear();
  mockReportMessage.mockClear();
  await resetEngine();
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await resetEngine();
  await prisma.$disconnect();
});

describe("dispatching searches on D1 (integration)", () => {
  it("makes a query due again when its poll could not be sent", async () => {
    const { sources } = memorySource();
    const failure = new Error("queue unavailable");

    failNextSend(failure);
    const query = await subscribed("orbit login", sources);

    expect(sentJobs).toEqual([]);
    expect(mockReportError).toHaveBeenCalledExactlyOnceWith(failure, expect.anything());

    await dispatchDueQueries(NOW, sources);

    expect(sentJobs).toEqual([pollOf(query)]);
  });

  it("sends a query only for the call that claimed it", async () => {
    const { sources } = memorySource();
    await subscribed("orbit login", sources);
    const due = await repositories.signalQuery.listDue({
      now: NEXT_RUN,
      sources: ["reddit"],
      limit: 10,
    });

    const sent = await Promise.all([
      dispatchQueries(due, NEXT_RUN),
      dispatchQueries(due, NEXT_RUN),
    ]);

    expect(sent.toSorted()).toEqual([0, 1]);
  });

  it("sends the other queries when one cannot be claimed", async () => {
    const { sources } = memorySource();
    const queries = [
      await subscribed("orbit login", sources),
      await subscribed("orbit sync", sources),
    ];
    sentJobs.length = 0;
    vi.spyOn(repositories.signalQuery, "moveNextRun").mockRejectedValueOnce(new Error("D1 lost"));

    await dispatchDueQueries(NEXT_RUN, sources);
    expect(sentJobs).toHaveLength(1);
    expect(mockReportError).toHaveBeenCalledTimes(1);

    await dispatchDueQueries(NEXT_RUN, sources);
    expect(sentJobs).toHaveLength(2);
    expect(sentJobs).toEqual(expect.arrayContaining(queries.map(pollOf)));
  });

  it("skips a source whose secret is missing and reports it once a day", async () => {
    const { sources: reddit } = memorySource();
    const load = vi.fn();
    const sources = createSignalSources({
      reddit: { secrets: [], load: async () => ({ adapter: { source: "reddit", poll: vi.fn() } }) },
      x: { secrets: ["SOCIALDATA_API_KEY"], load },
    });
    const product = await seedSubscriber("subscriber");
    const query = await subscribed("orbit login", reddit);
    await subscribeProduct({ ...phraseQuery(product, "orbit login"), source: "x" }, NOW, sources);
    sentJobs.length = 0;

    await dispatchDueQueries(NEXT_RUN, sources);
    await dispatchDueQueries(NEXT_RUN, sources);

    expect(sentJobs).toEqual([pollOf(query)]);
    expect(load).not.toHaveBeenCalled();
    expect(mockReportMessage).toHaveBeenCalledExactlyOnceWith(expect.any(String), "warning", {
      extra: { source: "x", missing: ["SOCIALDATA_API_KEY"] },
    });
  });
});

describe("the registered sources without their secrets, on D1 (integration)", () => {
  it("never polls Reddit and reports it off once a day", async () => {
    const query = await subscribed("orbit login", memorySource().sources);
    await dispatchDueQueries(NEXT_RUN);
    await dispatchDueQueries(NEXT_RUN);
    await deliverQueryJobs(signalSources);

    expect(sentJobs).toEqual([]);
    await expect(storedQuery(query)).resolves.toMatchObject({ failureCount: 0, lastRunAt: null });
    expect(
      mockReportMessage.mock.calls.filter(([, , { extra }]) => extra.source === "reddit"),
    ).toEqual([
      [
        expect.any(String),
        "warning",
        { extra: { source: "reddit", missing: ["CONTEXT_DEV_API_KEY"] } },
      ],
    ]);
  });
});

describe("running a search on D1 (integration)", () => {
  it("looks back first, then polls from an hour before the last successful run", async () => {
    const { poll, sources } = memorySource();
    poll.mockResolvedValueOnce(pollResult([], "cursor-1"));
    const query = await subscribed("orbit login", sources);

    await deliverQueryJobs(sources);
    const { lastRunAt: firstRun } = await storedQuery(query);

    if (firstRun === null) {
      throw new Error("The first run was not completed");
    }

    expect(poll.mock.calls[0]?.[1]).toEqual(new Date(firstRun.getTime() - time.THIRTY_DAYS));

    poll.mockRejectedValueOnce(
      new VendorError("context.dev timed out", { provider: "context_dev", retryable: true }),
    );
    await dispatchDueQueries(NEXT_RUN, sources);
    await deliverQueryJobs(sources);

    expect([...outcomes.values()]).toEqual(["acknowledged", { retryAfterSeconds: 30 }]);
    await expect(storedQuery(query)).resolves.toMatchObject({
      cursor: "cursor-1",
      failureCount: 1,
      lastRunAt: firstRun,
    });

    await enqueue({ type: "query.poll", queryId: query.id });
    await deliverQueryJobs(sources);

    const overlap = new Date(firstRun.getTime() - time.ONE_HOUR);
    expect(poll.mock.calls.slice(1).map(([, since]) => since)).toEqual([overlap, overlap]);
    expect(poll.mock.calls[2]?.[0]).toMatchObject({ cursor: "cursor-1" });
  });

  it.each([
    { source: "reddit", days: 30 },
    { source: "x", days: 30 },
    { source: "linkedin", days: 30 },
    { source: "web", days: 7 },
  ] as const)("looks back $days days on $source at first, and never further", async (look) => {
    const { source, days } = look;
    const { poll, sources } = memorySource({ source });
    const product = await seedSubscriber("subscriber");
    const { query } = await subscribeProduct(
      { ...phraseQuery(product, "orbit login"), source },
      NOW,
      sources,
    );
    const lookedBackMs = async () => {
      const { lastRunAt } = await storedQuery(query);
      return Number(lastRunAt) - Number(poll.mock.lastCall?.[1]);
    };

    await deliverQueryJobs(sources);
    await expect(lookedBackMs()).resolves.toBe(days * time.ONE_DAY);

    const longAgo = new Date(NOW.getTime() - 2 * time.THIRTY_DAYS);
    await prisma.signalQuery.update({ where: { id: query.id }, data: { lastRunAt: longAgo } });
    await enqueue({ type: "query.poll", queryId: query.id });
    await deliverQueryJobs(sources);

    expect(poll).toHaveBeenCalledTimes(2);
    await expect(lookedBackMs()).resolves.toBe(days * time.ONE_DAY);
  });

  it("records what a poll cost against its query", async () => {
    const { sources } = memorySource();
    const query = await subscribed("orbit login", sources);

    await deliverQueryJobs(sources);

    await expect(prisma.providerUsage.findMany()).resolves.toMatchObject([
      { queryId: query.id, provider: "context_dev", operation: "search", costMicros: 2000 },
    ]);
  });

  it("does nothing for a query that is gone, stopped or without an enabled source", async () => {
    const { poll, sources } = memorySource();
    const query = await subscribed("orbit login", sources);
    sentJobs.length = 0;

    await consumeEngineBatch(
      batchOf(
        delivery("poll", { type: "query.poll", queryId: query.id }),
        delivery("collect", { type: "query.collect", queryId: query.id, externalRunId: "run-1" }),
      ),
    );
    await dropSubscribers(query);
    await dispatchDueQueries(NOW, sources);
    await enqueue({ type: "query.poll", queryId: query.id });
    await enqueue({ type: "query.poll", queryId: "gone" });
    await deliverQueryJobs(sources);

    expect([...outcomes.values()]).toEqual(Array.from({ length: 4 }, () => "acknowledged"));
    expect(poll).not.toHaveBeenCalled();
    expect(mockReportError).not.toHaveBeenCalled();
    expect(mockReportMessage).not.toHaveBeenCalled();
    await expect(storedQuery(query)).resolves.toMatchObject({ failureCount: 0, lastRunAt: null });
  });

  it("does nothing when the query is gone by the time its job runs", async () => {
    const { poll, sources } = memorySource();

    await pollQueryJob({ type: "query.poll", queryId: randomUUID() }, sources);

    expect(poll).not.toHaveBeenCalled();
  });

  it("collects a provider's run through the adapter", async () => {
    const collect = vi.fn<Required<SignalSourceAdapter>["collect"]>(async () =>
      pollResult([newSignal("a")], "cursor-1"),
    );
    const { poll, sources } = memorySource({ collect });
    const product = await seedSubscriber("subscriber");
    const { query } = await subscribeProduct(phraseQuery(product, "orbit login"), NOW, sources);
    sentJobs.length = 0;

    await enqueue({ type: "query.collect", queryId: query.id, externalRunId: "run-1" });
    await deliverQueryJobs(sources);

    expect(collect).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: query.id }),
      "run-1",
    );
    expect(poll).not.toHaveBeenCalled();
    await expect(gradeJobsOf(product)).resolves.toEqual([["a"]]);
    await expect(storedQuery(query)).resolves.toMatchObject({ cursor: "cursor-1", runCount: 1 });
  });

  it("reports and drops a collect for an adapter without one", async () => {
    const { sources } = memorySource();
    const query = await subscribed("orbit login", sources);
    sentJobs.length = 0;

    await enqueue({ type: "query.collect", queryId: query.id, externalRunId: "run-1" });
    await deliverQueryJobs(sources);

    expect([...outcomes.values()]).toEqual(["acknowledged"]);
    expect(mockReportMessage).toHaveBeenCalledExactlyOnceWith(expect.any(String), "warning", {
      extra: { source: "reddit", queryId: query.id },
    });
    await expect(storedQuery(query)).resolves.toMatchObject({ failureCount: 0, runCount: 0 });
  });
});

describe("a search its provider runs, on D1 (integration)", () => {
  it("is started before its first poll, then left to its monitor, and stopped with a retry", async () => {
    const steps: string[] = [];
    const stop = vi.fn(async ({ externalMonitorId }: SignalQuery) => {
      steps.push(`stop ${String(externalMonitorId)}`);
    });
    const { poll, sources } = memorySource({
      lifecycle: {
        start: async ({ id }) => {
          steps.push("start");
          await repositories.signalQuery.setExternalMonitorId(id, "monitor-1");
        },
        stop,
      },
    });
    poll.mockImplementation(async ({ cursor, externalMonitorId }) => {
      steps.push(`poll with ${String(externalMonitorId)}`);
      return pollResult([], cursor);
    });
    const query = await subscribed("orbit login", sources);

    await deliverQueryJobs(sources);
    await dispatchDueQueries(NEXT_RUN, sources);
    expect(steps).toEqual(["start", "poll with monitor-1"]);
    expect(sentJobs).toEqual([]);

    await enqueue({ type: "query.poll", queryId: query.id });
    await deliverQueryJobs(sources);
    expect(steps.splice(0)).toEqual(["start", "poll with monitor-1", "poll with monitor-1"]);

    const failure = new Error("provider unavailable");
    const other = await subscribed("orbit sync", memorySource().sources);
    sentJobs.length = 0;
    await dropSubscribers(query);
    stop.mockRejectedValueOnce(failure);
    await dispatchDueQueries(NEXT_RUN, sources);
    expect(mockReportError).toHaveBeenCalledExactlyOnceWith(failure, expect.anything());
    expect(sentJobs).toEqual([pollOf(other)]);
    await expect(storedQuery(query)).resolves.toMatchObject({ externalMonitorId: "monitor-1" });

    await dispatchDueQueries(NEXT_RUN, sources);
    await dispatchDueQueries(NEXT_RUN, sources);
    expect(steps).toEqual(["stop monitor-1"]);
    await expect(storedQuery(query)).resolves.toMatchObject({
      externalMonitorId: null,
      status: "stopped",
    });
  });

  it("is stopped although more monitors than fit in a tick, of any source, keep failing", async () => {
    const stop = vi.fn(async ({ externalMonitorId }: SignalQuery) => {
      if (externalMonitorId === "failing") {
        throw new Error("provider refused");
      }
    });
    const lifecycle = { start: vi.fn(), stop };
    const sources = createSignalSources({
      reddit: {
        secrets: [],
        load: async () => ({ adapter: { source: "reddit", poll: vi.fn() }, lifecycle }),
      },
      linkedin: {
        secrets: [],
        load: async () => ({ adapter: { source: "linkedin", poll: vi.fn() }, lifecycle }),
      },
    });
    const seedStopped = async (
      source: SignalQuery["source"],
      externalMonitorId: string,
      minutesAgo: number,
    ) =>
      prisma.signalQuery.create({
        data: {
          fingerprint: `${source}:asking:${randomUUID()}`,
          source,
          kind: "asking",
          spec: { type: "phrase", phrase: "orbit login" },
          status: "stopped",
          intervalMinutes: 180,
          nextRunAt: NOW,
          externalMonitorId,
          updatedAt: new Date(NOW.getTime() - minutesAgo * time.ONE_MINUTE),
        },
      });
    const { monitorStopsPerTick } = engineConstants;

    for (let index = 0; index <= monitorStopsPerTick; index += 1) {
      await seedStopped("reddit", "failing", 60);
    }

    const sameSource = await seedStopped("reddit", "stoppable", 5);
    const otherSource = await seedStopped("linkedin", "stoppable", 5);

    await dispatchDueQueries(NOW, sources);
    expect(stop).toHaveBeenCalledTimes(monitorStopsPerTick);
    await expect(storedQuery(sameSource)).resolves.toMatchObject({
      externalMonitorId: "stoppable",
    });

    await dispatchDueQueries(NOW, sources);
    await expect(storedQuery(sameSource)).resolves.toMatchObject({ externalMonitorId: null });
    await expect(storedQuery(otherSource)).resolves.toMatchObject({ externalMonitorId: null });
    await expect(
      prisma.signalQuery.count({ where: { externalMonitorId: "failing" } }),
    ).resolves.toBe(monitorStopsPerTick + 1);
  });

  it("is not polled when its last subscriber leaves while the monitor starts", async () => {
    const { poll, sources } = memorySource({
      lifecycle: {
        start: async (query) => {
          await dropSubscribers(query);
          await repositories.signalQuery.syncStatuses({ now: NOW, previewEndsAfter: NOW });
        },
        stop: vi.fn(),
      },
    });
    await subscribed("orbit login", sources);

    await deliverQueryJobs(sources);

    expect([...outcomes.values()]).toEqual(["acknowledged"]);
    expect(poll).not.toHaveBeenCalled();
  });

  it("keeps the monitor id of a source that can no longer stop it", async () => {
    const { sources } = memorySource();
    const query = await subscribed("orbit login", sources);
    await repositories.signalQuery.setExternalMonitorId(query.id, "monitor-1");
    await dropSubscribers(query);

    await dispatchDueQueries(NOW, sources);

    await expect(storedQuery(query)).resolves.toMatchObject({
      externalMonitorId: "monitor-1",
      status: "stopped",
    });
  });
});
