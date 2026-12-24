import { httpStatus } from "@huglead/shared/constants";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { failNextSend, resetRateLimitFakes, sentJobs } from "../helpers/cloudflare-workers.js";
import {
  contextDevToken,
  runCompletedEvent,
  WEBHOOK_TEST_SECRET,
} from "../helpers/context-dev-webhook.js";

const { mockReportError } = vi.hoisted(() => {
  process.env.WEBHOOK_SECRET = "webhook-test-secret";

  return { mockReportError: vi.fn() };
});

vi.mock("../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/error-reporting.js")>()),
  reportError: mockReportError,
}));

const { app } = await import("../../src/app.js");
const { env } = await import("../../src/env.js");
const { prisma } = await import("@huglead/db");

const QUERY_ID = randomUUID();
const TOKEN = contextDevToken(QUERY_ID);

async function deliver(token: string | null, body: string): Promise<Response> {
  const query = token === null ? "" : `?token=${encodeURIComponent(token)}`;

  return app.request(`/api/webhooks/context-dev/${QUERY_ID}${query}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  });
}

beforeEach(() => {
  sentJobs.length = 0;
  mockReportError.mockClear();
  resetRateLimitFakes();
});

afterEach(() => {
  env.WEBHOOK_SECRET = WEBHOOK_TEST_SECRET;
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("POST /api/webhooks/context-dev/:queryId (integration)", () => {
  it("queues one collect of the finished scheduled run for the query in its path", async () => {
    const res = await deliver(TOKEN, JSON.stringify(runCompletedEvent("run_1")));

    expect(res.status).toBe(httpStatus.OK);
    await expect(res.json()).resolves.toEqual({ success: true });
    expect(sentJobs).toEqual([
      { type: "query.collect", queryId: QUERY_ID, externalRunId: "run_1" },
    ]);
  });

  it.each([
    { sent: "no token", token: null },
    { sent: "an empty token", token: "" },
    { sent: "a wrong token of the right length", token: "0".repeat(TOKEN.length) },
    { sent: "a longer token that starts with the right one", token: `${TOKEN}0` },
    { sent: "a token with characters outside ASCII", token: "é".repeat(TOKEN.length) },
    { sent: "another query's token", token: contextDevToken(randomUUID()) },
    { sent: "a token made with another secret", token: contextDevToken(QUERY_ID, "other") },
  ])("refuses $sent with 401 before it reads the body", async ({ token }) => {
    const res = await deliver(token, "not JSON");

    expect(res.status).toBe(httpStatus.UNAUTHORIZED);
    await expect(res.json()).resolves.toEqual({ success: false });
    expect(sentJobs).toEqual([]);
  });

  it("refuses every token with 401 while no secret is set", async () => {
    env.WEBHOOK_SECRET = undefined;

    for (const token of [
      TOKEN,
      contextDevToken(QUERY_ID, ""),
      contextDevToken(QUERY_ID, "undefined"),
    ]) {
      const res = await deliver(token, JSON.stringify(runCompletedEvent("run_1")));
      expect(res.status).toBe(httpStatus.UNAUTHORIZED);
    }

    expect(sentJobs).toEqual([]);
  });

  it.each([
    { event: "a baseline run", body: runCompletedEvent("run_1", "baseline") },
    { event: "another event", body: { event: "change.detected", data: { change: {} } } },
  ])("acknowledges $event without a job", async ({ body }) => {
    const res = await deliver(TOKEN, JSON.stringify(body));

    expect(res.status).toBe(httpStatus.OK);
    await expect(res.json()).resolves.toEqual({ success: true });
    expect(sentJobs).toEqual([]);
  });

  it.each([
    { body: "text that is not JSON", sent: "not JSON" },
    { body: "nothing", sent: "" },
    { body: "JSON without an event", sent: "{}" },
    { body: "a finished run without its run", sent: '{"event":"run.completed","data":{}}' },
    { body: "a run with an empty id", sent: JSON.stringify(runCompletedEvent("")) },
  ])("answers 400 to $body", async ({ sent }) => {
    const res = await deliver(TOKEN, sent);

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
    expect(sentJobs).toEqual([]);
  });

  it("answers 500 when the queue is down, so the vendor sends the event again", async () => {
    const failure = new Error("queue unavailable");
    failNextSend(failure);

    const refused = await deliver(TOKEN, JSON.stringify(runCompletedEvent("run_1")));
    expect(refused.status).toBe(httpStatus.INTERNAL_SERVER_ERROR);
    expect(sentJobs).toEqual([]);
    expect(mockReportError).toHaveBeenCalledExactlyOnceWith(failure);

    const retried = await deliver(TOKEN, JSON.stringify(runCompletedEvent("run_1")));
    expect(retried.status).toBe(httpStatus.OK);
    expect(sentJobs).toHaveLength(1);
  });
});
