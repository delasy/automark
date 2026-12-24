import { prisma, repositories, type SignalQuery } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dispatchDueQueries } from "../../src/engine/dispatcher.js";
import { enqueue } from "../../src/engine/enqueue.js";
import type { SignalSources } from "../../src/engine/sources/registry.js";
import { subscribeProduct } from "../../src/engine/subscriptions.js";
import { sentJobs } from "../helpers/cloudflare-workers.js";
import { outcomes } from "../helpers/engine-batch.js";
import {
  deliverQueryJobs,
  memorySource,
  phraseQuery,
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

function hoursLater(hours: number): Date {
  return new Date(NOW.getTime() + hours * time.ONE_HOUR);
}

async function subscribed(sources: SignalSources): Promise<SignalQuery> {
  const product = await seedSubscriber("subscriber");
  const { query } = await subscribeProduct(phraseQuery(product, "orbit login"), NOW, sources);
  sentJobs.length = 0;

  return query;
}

async function run({ id }: SignalQuery, sources: SignalSources, times = 1): Promise<void> {
  for (let index = 0; index < times; index += 1) {
    await enqueue({ type: "query.poll", queryId: id });
    await deliverQueryJobs(sources);
  }
}

beforeEach(async () => {
  mockReportError.mockClear();
  await resetEngine();
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await resetEngine();
  await prisma.$disconnect();
});

describe("the pace of a stored search on D1 (integration)", () => {
  it("is hourly after the fifth run when a lead came in, from the next claim on", async () => {
    const { sources } = memorySource();
    const query = await subscribed(sources);

    await run(query, sources);
    await repositories.signalQuery.recordLead(query.id, NOW);
    await run(query, sources, 3);
    await expect(storedQuery(query)).resolves.toMatchObject({ intervalMinutes: 180, runCount: 4 });

    await run(query, sources);
    await expect(storedQuery(query)).resolves.toMatchObject({
      intervalMinutes: 60,
      nextRunAt: hoursLater(3),
    });

    for (const hour of [3, 4]) {
      await dispatchDueQueries(hoursLater(hour), sources);
      await expect(storedQuery(query)).resolves.toMatchObject({ nextRunAt: hoursLater(hour + 1) });
    }

    expect(sentJobs).toHaveLength(2);
  });

  it("slows down after ten completed runs without a lead, not counting failed ones", async () => {
    const { poll, sources } = memorySource();
    const query = await subscribed(sources);

    await run(query, sources, 9);
    poll.mockRejectedValueOnce(new Error("provider unavailable"));
    await run(query, sources);
    await expect(storedQuery(query)).resolves.toMatchObject({ intervalMinutes: 180, runCount: 9 });

    await run(query, sources);
    await expect(storedQuery(query)).resolves.toMatchObject({
      intervalMinutes: 360,
      runCount: 10,
    });
  });

  it("does not repeat a paid run because its new pace could not be stored", async () => {
    const { sources } = memorySource();
    const query = await subscribed(sources);
    const failure = new Error("D1 lost");
    await run(query, sources, 9);
    outcomes.clear();
    vi.spyOn(repositories.signalQuery, "moveInterval").mockRejectedValueOnce(failure);

    await run(query, sources);

    expect([...outcomes.values()]).toEqual(["acknowledged"]);
    expect(mockReportError).toHaveBeenCalledExactlyOnceWith(failure, {
      extra: { phase: "engine_pace" },
    });
    await expect(storedQuery(query)).resolves.toMatchObject({
      failureCount: 0,
      intervalMinutes: 180,
      runCount: 10,
    });
  });
});
