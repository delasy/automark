import { prisma } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { env } from "../../src/env.js";
import { sentJobs } from "../helpers/cloudflare-workers.js";
import {
  deliverQueryJobs,
  memorySource,
  newSignal,
  phraseQuery,
  pollResult,
  resetEngine,
  seedReadySubscriber,
} from "../helpers/engine-source.js";
import { installFetchRoutes } from "../helpers/fetch-routes.js";
import { answerGrades } from "../helpers/grader.js";
import { loadWorker, runScheduled } from "../helpers/worker-runtime.js";

const { mockReportError, mockReportMessage } = vi.hoisted(() => ({
  mockReportError: vi.fn(),
  mockReportMessage: vi.fn(),
}));

vi.mock("../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/error-reporting.js")>()),
  reportError: mockReportError,
  reportMessage: mockReportMessage,
}));

const worker = await loadWorker();
const { dispatchDueQueries } = await import("../../src/engine/dispatcher.js");
const { gradeSignalsJob } = await import("../../src/engine/jobs/grade-signals.job.js");
const { replaceDeadSearches } = await import("../../src/engine/replace-searches.js");
const { subscribeProduct } = await import("../../src/engine/subscriptions.js");

const TEST_TIMEOUT_MS = 300_000;
const START = new Date("2026-06-01T00:00:00.000Z");
const END = day(30);
const PHRASES = ["one", "two", "three", "four", "five"].map((word) => `orbit silence ${word}`);

type Planner = NonNullable<Parameters<typeof replaceDeadSearches>[2]>;

function day(days: number): Date {
  return new Date(START.getTime() + days * time.ONE_DAY);
}

function nextEvery(days: number, now: Date, hour = 0): Date {
  const first = START.getTime() + hour * time.ONE_HOUR;
  const period = days * time.ONE_DAY;
  return new Date(first + (Math.floor((now.getTime() - first) / period) + 1) * period);
}

const planFirstUnknown: Planner = async (_product, subscriptions) => {
  const known = subscriptions.flatMap(({ query: { spec } }) =>
    spec.type === "phrase" ? [spec.phrase] : [],
  );
  const phrase = PHRASES.find((candidate) => !known.includes(candidate));

  return phrase === undefined
    ? []
    : [{ source: "reddit", kind: "asking", spec: { type: "phrase", phrase } }];
};

async function deliverJobs(sources: ReturnType<typeof memorySource>["sources"]): Promise<void> {
  await deliverQueryJobs(sources);

  for (const job of sentJobs.splice(0)) {
    if (job.type === "signals.grade") {
      await gradeSignalsJob(job);
    }
  }
}

async function activeSearches() {
  return prisma.signalQuery.findMany({
    where: { status: "active" },
    select: {
      id: true,
      intervalMinutes: true,
      nextRunAt: true,
      _count: { select: { products: { where: { droppedAt: null } } } },
    },
  });
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: START });
  env.OPENROUTER_API_KEY = "openrouter-test-key";
  installFetchRoutes();
  answerGrades();
  await resetEngine();
  await prisma.organization.deleteMany({ where: { deletedAt: { not: null } } });
});

afterEach(() => {
  env.OPENROUTER_API_KEY = undefined;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

afterAll(async () => {
  await resetEngine();
  await prisma.$disconnect();
});

describe("a month on its own, on D1 (integration)", () => {
  it(
    "speeds up a search that finds a lead every other day, and replaces each silent one after a week",
    async () => {
      const product = await seedReadySubscriber("founder");
      const { poll, sources } = memorySource();
      const { query: useful } = await subscribeProduct(
        phraseQuery(product, "orbit useful"),
        START,
        sources,
      );
      await subscribeProduct(phraseQuery(product, "orbit silence zero"), START, sources);
      let posts = 0;
      poll.mockImplementation(async ({ id }) => {
        if (id !== useful.id || new Date() < day(2 * posts)) {
          return pollResult([]);
        }

        posts += 1;
        return pollResult([newSignal(`post-${String(posts)}`)]);
      });
      const paces = new Set<number>();
      let now = START;

      while (now <= END) {
        vi.setSystemTime(now);

        if (now.getUTCHours() === 7 && now.getUTCMinutes() === 0) {
          await runScheduled(worker, "0 7 * * *");
        }

        await replaceDeadSearches(now, sources, planFirstUnknown);
        await dispatchDueQueries(now, sources);
        await deliverJobs(sources);

        const active = await activeSearches();
        expect(active.filter(({ _count: { products } }) => products === 0)).toEqual([]);
        paces.add(active.find(({ id }) => id === useful.id)?.intervalMinutes ?? 0);
        const moments = [
          ...active.map(({ nextRunAt }) => nextRunAt),
          nextEvery(1, now, 7),
          nextEvery(7, now),
        ];
        now = new Date(Math.min(...moments.map((moment) => moment.getTime())));
      }

      const history = await prisma.productQuery.findMany({
        include: { query: true },
        orderBy: { createdAt: "asc" },
      });
      const [first, ...silent] = history.toSorted(
        (left, right) => right.leadCount - left.leadCount,
      );
      expect(first).toMatchObject({
        queryId: useful.id,
        droppedAt: null,
        leadCount: posts,
        subscribedAt: START,
      });
      expect(Math.min(...paces)).toBe(60);
      expect(
        silent.map(({ createdAt, droppedAt, query: { spec } }) => ({ createdAt, droppedAt, spec })),
      ).toEqual(
        ["orbit silence zero", ...PHRASES.slice(0, 4)].map((phrase, week) => ({
          createdAt: day(7 * week),
          droppedAt: week < 4 ? day(7 * (week + 1)) : null,
          spec: { type: "phrase", phrase },
        })),
      );
      expect(silent.slice(0, 4).map(({ query }) => query)).toEqual(
        Array.from({ length: 4 }, () =>
          expect.objectContaining({ intervalMinutes: 1440, status: "stopped" }),
        ),
      );
      expect(mockReportError).not.toHaveBeenCalled();
      expect(mockReportMessage).not.toHaveBeenCalled();
    },
    TEST_TIMEOUT_MS,
  );
});
