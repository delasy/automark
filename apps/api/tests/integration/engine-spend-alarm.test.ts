import { prisma, repositories, type SignalQuery } from "@huglead/db";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dispatchDueQueries } from "../../src/engine/dispatcher.js";
import { subscribeProduct } from "../../src/engine/subscriptions.js";
import * as claims from "../../src/lib/claims.js";
import { failNextSend, sentJobs } from "../helpers/cloudflare-workers.js";
import {
  memorySource,
  phraseQuery,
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

vi.mock("../../src/lib/claims.js", { spy: true });

const THRESHOLD_MICROS = 25_000_000;
const { sources } = memorySource();

function at(time: string, day = "2026-06-02"): Date {
  return new Date(`${day}T${time}Z`);
}

async function spend(costMicros: number, createdAt: Date): Promise<void> {
  await repositories.providerUsage.create({
    provider: "apify",
    operation: "posts",
    units: 1,
    costMicros,
    createdAt,
  });
}

async function subscribedAt(now: Date): Promise<SignalQuery> {
  const product = await seedSubscriber("subscriber");
  const { query } = await subscribeProduct(phraseQuery(product, "orbit login"), now, sources);
  sentJobs.length = 0;

  return query;
}

async function expectNextRun(query: SignalQuery, nextRunAt: Date): Promise<void> {
  await expect(storedQuery(query)).resolves.toMatchObject({ intervalMinutes: 180, nextRunAt });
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

describe("the daily spend alarm on D1 (integration)", () => {
  it("doubles the wait of due searches from $25 until midnight UTC and reports it once", async () => {
    await spend(2 * THRESHOLD_MICROS, at("23:59:59.999", "2026-06-01"));
    await spend(THRESHOLD_MICROS - 1, at("00:00:00.000"));
    const query = await subscribedAt(at("06:00:00.000"));

    await dispatchDueQueries(at("09:00:00.000"), sources);
    await expectNextRun(query, at("12:00:00.000"));
    expect(mockReportMessage).not.toHaveBeenCalled();

    await spend(1, at("11:00:00.000"));
    await dispatchDueQueries(at("12:00:00.000"), sources);
    await expectNextRun(query, at("18:00:00.000"));

    await dispatchDueQueries(at("18:00:00.000"), sources);
    await expectNextRun(query, at("00:00:00.000", "2026-06-03"));
    expect(mockReportMessage).toHaveBeenCalledExactlyOnceWith(expect.any(String), "error", {
      extra: {
        day: "2026-06-02",
        spentMicros: THRESHOLD_MICROS,
        thresholdMicros: THRESHOLD_MICROS,
      },
    });

    await dispatchDueQueries(at("00:00:00.000", "2026-06-03"), sources);
    await expectNextRun(query, at("03:00:00.000", "2026-06-03"));
    expect(mockReportMessage).toHaveBeenCalledTimes(1);
    expect(sentJobs).toHaveLength(4);
  });

  it("leaves the first run of a new search alone and gives back a claim that was not sent", async () => {
    await spend(THRESHOLD_MICROS, at("01:00:00.000"));
    const query = await subscribedAt(at("06:00:00.000"));
    await expectNextRun(query, at("09:00:00.000"));

    const failure = new Error("queue unavailable");
    failNextSend(failure);
    await dispatchDueQueries(at("09:05:00.000"), sources);

    expect(mockReportError).toHaveBeenCalledExactlyOnceWith(failure, expect.anything());
    await expectNextRun(query, at("09:00:00.000"));
  });

  it("still slows searches down when the report cannot be claimed", async () => {
    await spend(THRESHOLD_MICROS, at("01:00:00.000"));
    const query = await subscribedAt(at("06:00:00.000"));
    const failure = new Error("claims unavailable");
    vi.mocked(claims.claimOnce).mockRejectedValueOnce(failure);

    await dispatchDueQueries(at("09:00:00.000"), sources);

    await expectNextRun(query, at("15:00:00.000"));
    expect(mockReportError).toHaveBeenCalledExactlyOnceWith(failure, {
      extra: { phase: "engine_spend_report" },
    });
    expect(mockReportMessage).not.toHaveBeenCalled();
  });

  it("reports a spend it cannot read and keeps the normal pace", async () => {
    await spend(THRESHOLD_MICROS, at("01:00:00.000"));
    const query = await subscribedAt(at("06:00:00.000"));
    const failure = new Error("D1 lost");
    vi.spyOn(repositories.providerUsage, "costMicrosSince").mockRejectedValueOnce(failure);

    await dispatchDueQueries(at("09:00:00.000"), sources);

    expect(sentJobs).toEqual([{ type: "query.poll", queryId: query.id }]);
    await expectNextRun(query, at("12:00:00.000"));
    expect(mockReportError).toHaveBeenCalledExactlyOnceWith(failure, {
      extra: { phase: "engine_spend_read" },
    });
    expect(mockReportMessage).not.toHaveBeenCalled();
  });
});
