import { httpStatus } from "@huglead/shared/constants";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { webSource } from "../../../../src/engine/sources/web.js";
import { answerFetch, installFetchRoutes } from "../../../helpers/fetch-routes.js";
import { competitorQuery, signalQuery } from "../../../helpers/signal-query.js";
import { SEARCH_URL, webResult } from "../../../helpers/web-answers.js";
import {
  refuseDeletion,
  refuseList,
  serveMonitor,
  serveMonitors,
  serveRun,
} from "../../../helpers/web-monitors.js";

vi.hoisted(() => {
  process.env.CONTEXT_DEV_API_KEY = "context-test-key";
});

const SINCE = new Date("2026-12-17T23:59:59.999Z");
const NEWS_INDEX = { id: "news", date: { from: "2026-12-17" } };
const WEB_INDEX = {
  id: "web",
  date: { from: "2026-12-17" },
  excludeDomains: ["reddit.com", "x.com", "twitter.com", "linkedin.com"],
};

function answerResults(...results: ReturnType<typeof webResult>[]): Request[] {
  return answerFetch(SEARCH_URL, () =>
    Response.json({ results, next_cursor: null }, { headers: { "X-Credits-Used": "2" } }),
  );
}

function pollFor(phrase: string, data: Partial<Parameters<typeof signalQuery>[0]> = {}) {
  return webSource.adapter.poll(
    signalQuery({ source: "web", kind: "hiring", ...data, spec: { type: "phrase", phrase } }),
    SINCE,
  );
}

async function storedIdsFor(...urls: string[]): Promise<string[]> {
  answerResults(...urls.map((url) => webResult(url, { title: "Orbit" })));
  const { signals } = await pollFor("orbit");

  return signals.map(({ externalId }) => externalId);
}

beforeEach(() => {
  installFetchRoutes();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the web source", () => {
  it.each([
    { kind: "funding", index: NEWS_INDEX },
    { kind: "launch", index: NEWS_INDEX },
    { kind: "hiring", index: WEB_INDEX },
    { kind: "asking", index: WEB_INDEX },
  ] as const)("searches the $index.id index once for $kind", async ({ index, kind }) => {
    const requests = answerResults();

    await expect(
      pollFor('“hiring” a "head of support"', { kind, cursor: "run-1" }),
    ).resolves.toEqual({
      signals: [],
      cursor: "run-1",
      usage: { provider: "context_dev", operation: "web_search", units: 2, costMicros: 4000 },
    });

    expect(requests).toHaveLength(1);
    await expect(requests[0]?.json()).resolves.toEqual({
      query: "hiring a head of support",
      index,
      limit: 20,
    });
  });

  it("turns each dated page that contains the phrase into a signal without a person", async () => {
    answerResults(
      webResult("https://jobs.example/support?id=7#apply", {
        title: "Head of Support",
        description: "Lumen is hiring in Oslo.",
        published_at: "2026-12-19T08:30:00+01:00",
      }),
      webResult("https://jobs.example/sales", { title: "Head of Sales" }),
      webResult("https://jobs.example/undated", {
        title: "Hiring a head of support",
        published_at: null,
      }),
    );

    const { signals } = await pollFor("hiring head of support");

    expect(signals).toEqual([
      {
        externalId: "https://jobs.example/support?id=7",
        kind: "hiring",
        url: "https://jobs.example/support?id=7#apply",
        authorName: null,
        authorHandle: null,
        authorProfileUrl: null,
        authorHeadline: null,
        companyName: null,
        companyDomain: null,
        text: "Head of Support\nLumen is hiring in Oslo.",
        parentUrl: null,
        postedAt: new Date("2026-12-19T07:30:00.000Z"),
      },
    ]);
  });

  it("drops pages of the sites it leaves out, and nothing that only looks like them", async () => {
    const kept = [
      "https://reddit.com.example/r/orbit",
      "https://invented-x.com/orbit",
      "https://news.example/?from=https://x.com/orbit",
    ];

    await expect(
      storedIdsFor(
        "https://reddit.com/r/orbit",
        "https://old.reddit.com/r/orbit",
        "https://X.com/orbit",
        "https://mobile.twitter.com/orbit",
        "http://no.linkedin.com/company/orbit",
        "not a url",
        ...kept,
      ),
    ).resolves.toEqual(kept);
  });

  it("gives a page the same id whatever its fragment", async () => {
    await expect(
      storedIdsFor(
        "https://news.example/orbit",
        "https://news.example/orbit#",
        "https://NEWS.example/orbit#comments",
      ),
    ).resolves.toEqual(Array.from({ length: 3 }, () => "https://news.example/orbit"));
  });

  it("refuses a competitor before any request", async () => {
    const requests = answerResults();

    await expect(webSource.adapter.poll(competitorQuery, SINCE)).rejects.toMatchObject({
      name: "VendorError",
      retryable: false,
    });
    expect(requests).toEqual([]);
  });
});

describe("collecting a monitor's run", () => {
  const DETECTED_AT = new Date("2026-12-24T09:00:12.000Z");
  const monitored = signalQuery({
    source: "web",
    kind: "hiring",
    spec: { type: "phrase", phrase: "hiring head of support" },
    externalMonitorId: "mon/1",
    cursor: "run_0",
  });

  function collect(query: typeof monitored, runId: string) {
    return webSource.adapter.collect?.(query, runId);
  }

  it("reads the run by its encoded ids and drops the pages a search would drop", async () => {
    const after = "Hiring a head of support";
    const read = serveRun({
      monitorId: "mon/1",
      runId: "run/../1?",
      credits: 2,
      detectedAt: DETECTED_AT,
      evidence: [
        { url: "https://jobs.example/kept#apply", after },
        { url: "https://old.reddit.com/r/jobs", after },
        { after },
      ],
    });

    await expect(collect(monitored, "run/../1?")).resolves.toMatchObject({
      signals: [
        {
          externalId: "https://jobs.example/kept",
          url: "https://jobs.example/kept#apply",
          text: after,
          postedAt: DETECTED_AT,
        },
      ],
      cursor: "run/../1?",
      usage: { provider: "context_dev", operation: "monitor_run", units: 2, costMicros: 4000 },
    });
    expect(read.toSorted()).toEqual([
      "GET /changes/chg%2Frun%2F..%2F1%3F",
      "GET /mon%2F1",
      "GET /mon%2F1/runs/run%2F..%2F1%3F",
    ]);
  });

  it("answers a run it already collected without a request or a cost", async () => {
    await expect(collect(monitored, "run_0")).resolves.toEqual({
      signals: [],
      cursor: "run_0",
      usage: { provider: "context_dev", operation: "monitor_run", units: 0, costMicros: 0 },
    });
  });

  it("fails for good without a monitor, and for a run of another monitor", async () => {
    await expect(collect({ ...monitored, externalMonitorId: null }, "run_1")).rejects.toMatchObject(
      { name: "VendorError", retryable: false },
    );

    answerFetch("https://api.context.dev/v1/monitors/mon%2F1/runs/run_1", () =>
      Response.json({ error_code: "NOT_FOUND" }, { status: httpStatus.NOT_FOUND }),
    );
    await expect(collect(monitored, "run_1")).rejects.toMatchObject({
      name: "VendorError",
      retryable: false,
      code: "NOT_FOUND",
    });
  });
});

describe("stopping a query's monitors", () => {
  it.each([
    { failure: "the list fails", refuse: () => refuseList("query-1") },
    { failure: "deleting a duplicate fails", refuse: () => refuseDeletion("mon_duplicate") },
  ])("keeps the saved monitor when $failure", async ({ refuse }) => {
    const service = serveMonitors("query-1");
    serveMonitor(service, "mon_1");
    serveMonitor(service, "mon_duplicate");
    refuse();

    await expect(
      webSource.lifecycle?.stop(
        signalQuery({
          source: "web",
          spec: { type: "phrase", phrase: "orbit" },
          externalMonitorId: "mon_1",
        }),
      ),
    ).rejects.toMatchObject({ name: "VendorError", status: httpStatus.SERVICE_UNAVAILABLE });

    expect(service.left).toContain("mon_1");
  });

  it("finds them by the query's tag when no id was saved", async () => {
    const service = serveMonitors("query-1");
    serveMonitor(service, "mon_1");

    await webSource.lifecycle?.stop(
      signalQuery({ source: "web", spec: { type: "phrase", phrase: "orbit" } }),
    );

    expect([...service.left]).toEqual([]);
  });
});
