import type { SignalQuery } from "@huglead/db";
import { httpStatus, time } from "@huglead/shared/constants";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sentJobs } from "../helpers/cloudflare-workers.js";
import { contextDevToken, runCompletedEvent } from "../helpers/context-dev-webhook.js";
import { outcomes } from "../helpers/engine-batch.js";
import { answerFetch, installFetchRoutes } from "../helpers/fetch-routes.js";
import { SEARCH_URL } from "../helpers/web-answers.js";
import {
  listedMonitor,
  type MonitorService,
  refuseDeletion,
  refuseNewMonitors,
  serveMonitor,
  serveMonitorPages,
  serveMonitors,
  serveRun,
  vendorFailure,
} from "../helpers/web-monitors.js";

const { mockReportError, mockReportMessage } = vi.hoisted(() => {
  process.env.BASE_URL = "https://api.huglead.com";
  process.env.CONTEXT_DEV_API_KEY = "context-test-key";
  process.env.WEBHOOK_SECRET = "webhook-test-secret";

  return { mockReportError: vi.fn(), mockReportMessage: vi.fn() };
});

vi.mock("../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/error-reporting.js")>()),
  reportError: mockReportError,
  reportMessage: mockReportMessage,
}));

const { app } = await import("../../src/app.js");
const { prisma, repositories } = await import("@huglead/db");
const { checkMonitors, dispatchDueQueries } = await import("../../src/engine/dispatcher.js");
const { enqueue } = await import("../../src/engine/enqueue.js");
const { signalSources } = await import("../../src/engine/sources/registry.js");
const { subscribeProduct } = await import("../../src/engine/subscriptions.js");
const { deliverQueryJobs, gradeJobsOf, phraseQuery, resetEngine, seedSubscriber, storedQuery } =
  await import("../helpers/engine-source.js");

const NOW = new Date();
const NEXT_DAY = new Date(NOW.getTime() + time.ONE_DAY);
const DETECTED_AT = new Date(NOW.getTime() - time.ONE_HOUR);
const PUBLISHED_AT = new Date(NOW.getTime() - 2 * time.ONE_DAY);

async function subscribed() {
  const product = await seedSubscriber("subscriber");
  const { query } = await subscribeProduct(
    { ...phraseQuery(product, 'hiring "head of support"'), source: "web", kind: "hiring" },
    NOW,
  );

  return { product, query };
}

function answerSearches(): Request[] {
  return answerFetch(SEARCH_URL, () => Response.json({ results: [] }));
}

async function pollAgain({ id }: SignalQuery): Promise<void> {
  await enqueue({ type: "query.poll", queryId: id });
  await deliverQueryJobs(signalSources);
}

async function dropSubscribers({ id }: SignalQuery): Promise<void> {
  await prisma.productQuery.updateMany({ where: { queryId: id }, data: { droppedAt: NOW } });
}

beforeEach(async () => {
  mockReportError.mockClear();
  mockReportMessage.mockClear();
  installFetchRoutes();
  await resetEngine();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

afterAll(async () => {
  await resetEngine();
  await prisma.$disconnect();
});

describe("starting a web monitor on D1 (integration)", () => {
  it("creates one daily monitor before the first search, then leaves the query to it", async () => {
    const { query } = await subscribed();
    const { created, requests } = serveMonitors(query.id);
    const searches = answerSearches();

    await deliverQueryJobs(signalSources);

    expect(requests).toEqual(["list", "POST mon_1"]);
    expect(created).toEqual([
      {
        name: `Query ${query.id}`,
        target: {
          type: "search",
          query:
            "hiring head of support -site:reddit.com -site:x.com -site:twitter.com -site:linkedin.com",
        },
        change_detection: { type: "exact" },
        schedule: { type: "interval", frequency: 1440, unit: "minutes" },
        webhook: {
          url: `https://api.huglead.com/api/webhooks/context-dev/${query.id}?token=${contextDevToken(query.id)}`,
          events: ["run.completed"],
          retry: {},
        },
        tags: [`query-${query.id}`],
      },
    ]);
    expect(searches).toHaveLength(1);
    await expect(storedQuery(query)).resolves.toMatchObject({
      externalMonitorId: "mon_1",
      runCount: 1,
    });

    await dispatchDueQueries(NEXT_DAY);
    expect(sentJobs).toEqual([]);
  });

  it("reuses the monitor of a run that crashed before saving its id", async () => {
    const { query } = await subscribed();
    const { created } = serveMonitors(query.id);
    const searches = answerSearches();
    vi.spyOn(repositories.signalQuery, "setExternalMonitorId").mockRejectedValueOnce(
      new Error("D1 lost"),
    );

    await deliverQueryJobs(signalSources);
    expect([...outcomes.values()]).toEqual([{ retryAfterSeconds: 30 }]);
    await expect(storedQuery(query)).resolves.toMatchObject({ externalMonitorId: null });

    await pollAgain(query);
    expect(created).toHaveLength(1);
    expect(searches).toHaveLength(1);
    await expect(storedQuery(query)).resolves.toMatchObject({ externalMonitorId: "mon_1" });
  });

  it("leaves one monitor when two runs create one at the same time", async () => {
    const { query } = await subscribed();
    const bothListed = Promise.withResolvers<void>();
    let lists = 0;
    const { left, requests } = serveMonitors(query.id, {
      beforeList: async () => {
        lists += 1;

        if (lists === 2) {
          bothListed.resolve();
        }

        await bothListed.promise;
      },
    });
    answerSearches();

    await pollAgain(query);

    const { externalMonitorId } = await storedQuery(query);
    expect(requests).toEqual(expect.arrayContaining(["POST mon_1", "POST mon_2"]));
    expect([...left]).toEqual([externalMonitorId]);
  });

  it("keeps its monitor when another run found it and saved it first", async () => {
    const { query } = await subscribed();
    const { left } = serveMonitors(query.id, {
      afterCreate: async (monitorId) => {
        await repositories.signalQuery.setExternalMonitorId(query.id, monitorId);
      },
    });
    answerSearches();

    await deliverQueryJobs(signalSources);

    expect([...left]).toEqual(["mon_1"]);
    await expect(storedQuery(query)).resolves.toMatchObject({ externalMonitorId: "mon_1" });
  });

  it("searches daily while the plan has no monitor left, reporting it once a day", async () => {
    const { query } = await subscribed();
    serveMonitors(query.id);
    refuseNewMonitors(httpStatus.FORBIDDEN, "MONITOR_LIMIT_EXCEEDED");
    const searches = answerSearches();

    await deliverQueryJobs(signalSources);
    await dispatchDueQueries(NEXT_DAY);
    await deliverQueryJobs(signalSources);

    expect(searches).toHaveLength(2);
    expect(
      mockReportMessage.mock.calls.filter(([, , { extra }]) => extra.provider === "context_dev"),
    ).toEqual([[expect.any(String), "warning", { extra: { provider: "context_dev" } }]]);
    expect(mockReportError).not.toHaveBeenCalled();
    await expect(storedQuery(query)).resolves.toMatchObject({
      externalMonitorId: null,
      failureCount: 0,
      runCount: 2,
    });
  });

  it("fails the run when the vendor refuses the monitor for another reason", async () => {
    const { query } = await subscribed();
    serveMonitors(query.id);
    refuseNewMonitors(httpStatus.FORBIDDEN, "INSUFFICIENT_PERMISSIONS");
    const searches = answerSearches();

    await deliverQueryJobs(signalSources);

    expect(searches).toEqual([]);
    expect(mockReportMessage).not.toHaveBeenCalled();
    expect(mockReportError).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ name: "VendorError", code: "INSUFFICIENT_PERMISSIONS" }),
      expect.anything(),
    );
    await expect(storedQuery(query)).resolves.toMatchObject({ failureCount: 1, lastRunAt: null });
  });
});

describe("collecting a web monitor's run on D1 (integration)", () => {
  it("stores what the vendor's API says the run found, once, with its cost", async () => {
    const { product, query } = await subscribed();
    const { created } = serveMonitors(query.id);
    answerSearches();
    await deliverQueryJobs(signalSources);

    const callWebhook = async (runId: string) => {
      const res = await app.request(String(created[0]?.webhook.url), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(runCompletedEvent(runId)),
      });

      expect(res.status).toBe(httpStatus.OK);
      await deliverQueryJobs(signalSources);
    };
    const read = serveRun({
      monitorId: "mon_1",
      runId: "run_1",
      credits: 2,
      detectedAt: DETECTED_AT,
      evidence: [
        { url: "https://jobs.example/dated", after: "Lumen is hiring a Head of Support" },
        { url: "https://jobs.example/undated", after: "Hiring: head of support, Oslo" },
        { url: "https://jobs.example/unrelated", after: "Garden tools on sale" },
      ],
      results: [
        { url: "https://jobs.example/dated", published_at: PUBLISHED_AT.toISOString() },
        { url: "https://jobs.example/undated", published_at: null },
      ],
    });

    await callWebhook("run_1");

    const usage = {
      queryId: query.id,
      provider: "context_dev",
      operation: "monitor_run",
      units: 2,
      costMicros: 4000,
    };
    expect(read).toHaveLength(3);
    await expect(prisma.signal.findMany({ orderBy: { externalId: "asc" } })).resolves.toMatchObject(
      [
        {
          source: "web",
          kind: "hiring",
          externalId: "https://jobs.example/dated",
          text: "Lumen is hiring a Head of Support",
          postedAt: PUBLISHED_AT,
        },
        { externalId: "https://jobs.example/undated", postedAt: DETECTED_AT },
      ],
    );
    await expect(gradeJobsOf(product)).resolves.toEqual([
      ["https://jobs.example/dated", "https://jobs.example/undated"],
    ]);
    await expect(prisma.providerUsage.findMany()).resolves.toMatchObject([usage]);

    await callWebhook("run_1");
    expect(read).toHaveLength(3);
    await expect(prisma.providerUsage.count()).resolves.toBe(1);

    serveRun({ monitorId: "mon_1", runId: "run_2", credits: 2, detectedAt: DETECTED_AT });
    await callWebhook("run_2");
    await expect(prisma.providerUsage.findMany()).resolves.toMatchObject([usage, usage]);
    await expect(prisma.signal.count()).resolves.toBe(2);
    await expect(storedQuery(query)).resolves.toMatchObject({ cursor: "run_2", failureCount: 0 });
    expect(mockReportError).not.toHaveBeenCalled();
  });
});

describe("stopping a web monitor on D1 (integration)", () => {
  it("deletes every monitor of a query without subscribers, trying again after a failure", async () => {
    const { query } = await subscribed();
    const service = serveMonitors(query.id);
    answerSearches();
    await deliverQueryJobs(signalSources);
    serveMonitor(service, "mon_duplicate");
    await dropSubscribers(query);

    refuseDeletion("mon_1");
    await dispatchDueQueries(NOW);
    expect(mockReportError).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ name: "VendorError", status: httpStatus.SERVICE_UNAVAILABLE }),
      expect.anything(),
    );
    await expect(storedQuery(query)).resolves.toMatchObject({ externalMonitorId: "mon_1" });

    serveMonitor(service, "mon_1");
    await dispatchDueQueries(NOW);
    expect([...service.left]).toEqual([]);
    await expect(storedQuery(query)).resolves.toMatchObject({
      externalMonitorId: null,
      status: "stopped",
    });
  });

  it("counts a monitor that is already gone as deleted", async () => {
    const { query } = await subscribed();
    const { left } = serveMonitors(query.id);
    answerSearches();
    await deliverQueryJobs(signalSources);
    left.clear();
    await dropSubscribers(query);

    await dispatchDueQueries(NOW);

    expect(mockReportError).not.toHaveBeenCalled();
    await expect(storedQuery(query)).resolves.toMatchObject({ externalMonitorId: null });
  });
});

describe("checking web monitors once a day on D1 (integration)", () => {
  async function watch(
    id: string,
    externalMonitorId: string | null,
    status: SignalQuery["status"] = "active",
  ): Promise<void> {
    await prisma.signalQuery.create({
      data: {
        id,
        externalMonitorId,
        fingerprint: `web:hiring:${id}`,
        intervalMinutes: 1440,
        kind: "hiring",
        nextRunAt: NOW,
        source: "web",
        spec: { type: "phrase", phrase: id },
        status,
      },
    });
  }

  function serveEach(...ids: string[]): MonitorService {
    const service: MonitorService = { created: [], left: new Set(), requests: [] };

    for (const id of ids) {
      serveMonitor(service, id);
    }

    return service;
  }

  async function savedMonitors() {
    const queries = await prisma.signalQuery.findMany();
    return Object.fromEntries(queries.map((query) => [query.id, query.externalMonitorId]));
  }

  it("resumes the monitors the vendor paused and warns once", async () => {
    const statuses = ["paused", "active", "failed"];
    const { requests } = serveEach(...statuses.map((status) => `mon_${status}`), "mon_paused_too");
    await Promise.all(statuses.map((status) => watch(`q_${status}`, `mon_${status}`)));
    await watch("q_paused_too", "mon_paused_too");
    serveMonitorPages([
      ...statuses.map((status) => listedMonitor(`mon_${status}`, `query-q_${status}`, { status })),
      listedMonitor("mon_paused_too", "query-q_paused_too", { status: "paused" }),
    ]);

    await checkMonitors();

    expect(requests.toSorted()).toEqual([
      'PATCH mon_paused {"status":"active"}',
      'PATCH mon_paused_too {"status":"active"}',
    ]);
    expect(mockReportMessage).toHaveBeenCalledExactlyOnceWith(expect.any(String), "warning", {
      extra: { provider: "context_dev", resumed: 2 },
    });
    expect(mockReportError).not.toHaveBeenCalled();
  });

  it("warns once about the monitors whose results did not reach this deployment", async () => {
    const failure = {
      consecutive_failures: 2,
      last_failed_at: NOW.toISOString(),
      last_message: "Webhook endpoint returned HTTP 401.",
      last_status: "rejected",
    } as const;
    const unanswered = {
      ...failure,
      consecutive_failures: 5,
      last_message: "Webhook endpoint did not respond.",
      last_status: "failed",
    } as const;
    serveEach("mon_refused", "mon_unanswered", "mon_working", "mon_gone");
    await watch("q_refused", "mon_refused");
    await watch("q_unanswered", "mon_unanswered");
    await watch("q_working", "mon_working");
    serveMonitorPages([
      listedMonitor("mon_refused", "query-q_refused", { failure }),
      listedMonitor("mon_unanswered", "query-q_unanswered", { failure: unanswered }),
      listedMonitor("mon_working", "query-q_working"),
      listedMonitor("mon_gone", "query-q_gone", { failure }),
      listedMonitor("mon_elsewhere", "query-q_working", {
        failure,
        origin: "https://api.huglead.com.example",
      }),
    ]);

    await checkMonitors();

    expect(mockReportMessage).toHaveBeenCalledExactlyOnceWith(expect.any(String), "warning", {
      extra: {
        failing: 2,
        mostInARow: 5,
        provider: "context_dev",
        reasons: ["failed", "rejected 401"],
      },
    });
  });

  it("deletes this deployment's monitors without an active query, and duplicates, on every page", async () => {
    const kept = ["mon_saved", "mon_unsaved", "mon_untagged", "mon_elsewhere", "mon_no_webhook"];
    const { left } = serveEach(...kept, "mon_gone", "mon_stopped", "mon_duplicate");
    await watch("q_saved", "mon_saved");
    await watch("q_unsaved", null);
    await watch("q_stopped", "mon_stopped", "stopped");
    serveMonitorPages(
      [
        listedMonitor("mon_gone", "query-q_gone"),
        listedMonitor("mon_saved", "query-q_saved"),
        listedMonitor("mon_unsaved", "query-q_unsaved"),
        listedMonitor("mon_untagged", "invented"),
      ],
      [
        listedMonitor("mon_elsewhere", "query-q_gone", {
          origin: "https://api.huglead.com.example",
        }),
        listedMonitor("mon_no_webhook", "query-q_gone", { origin: null }),
        listedMonitor("mon_stopped", "query-q_stopped"),
      ],
      [listedMonitor("mon_duplicate", "query-q_saved")],
    );

    await checkMonitors();

    expect([...left].toSorted()).toEqual(kept.toSorted());
    await expect(savedMonitors()).resolves.toEqual({
      q_saved: "mon_saved",
      q_stopped: null,
      q_unsaved: null,
    });
    expect(mockReportMessage).not.toHaveBeenCalled();
  });

  it("changes nothing when a page of the list fails", async () => {
    const { requests } = serveEach("mon_gone", "mon_paused", "mon_unlisted");
    await watch("q_paused", "mon_paused");
    await watch("q_unlisted", "mon_unlisted");
    serveMonitorPages(
      [
        listedMonitor("mon_gone", "query-q_gone"),
        listedMonitor("mon_paused", "query-q_paused", { status: "paused" }),
      ],
      vendorFailure(httpStatus.SERVICE_UNAVAILABLE, "INTERNAL_ERROR"),
    );

    await expect(checkMonitors()).rejects.toMatchObject({
      name: "VendorError",
      status: httpStatus.SERVICE_UNAVAILABLE,
    });
    expect(requests).toEqual([]);
  });

  it("starts a new monitor for a query whose saved one is gone", async () => {
    const { query } = await subscribed();
    const { left } = serveMonitors(query.id);
    answerSearches();
    await deliverQueryJobs(signalSources);
    left.clear();
    serveMonitorPages([]);

    await checkMonitors();
    await dispatchDueQueries(NEXT_DAY);
    await deliverQueryJobs(signalSources);

    await expect(storedQuery(query)).resolves.toMatchObject({ externalMonitorId: "mon_2" });
    expect([...left]).toEqual(["mon_2"]);
  });

  it("clears a saved id only on a 404, and keeps the query's other monitor then", async () => {
    const { left } = serveEach("mon_unlisted", "mon_spare", "mon_gone");
    left.delete("mon_gone");
    await watch("q_unlisted", "mon_unlisted");
    await watch("q_broken", "mon_broken");
    await watch("q_gone", "mon_gone");
    refuseDeletion("mon_broken");
    serveMonitorPages([listedMonitor("mon_spare", "query-q_gone")]);

    await checkMonitors();

    await expect(savedMonitors()).resolves.toEqual({
      q_broken: "mon_broken",
      q_gone: null,
      q_unlisted: "mon_unlisted",
    });
    expect([...left]).toEqual(["mon_unlisted", "mon_spare"]);
    expect(mockReportError).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ name: "VendorError", status: httpStatus.SERVICE_UNAVAILABLE }),
      { extra: { phase: "engine_monitor_check" } },
    );
  });
});
