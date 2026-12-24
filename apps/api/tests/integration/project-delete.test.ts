import { httpStatus } from "@huglead/shared/constants";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EngineMessage } from "../../src/engine/messages.js";
import { sentJobs } from "../helpers/cloudflare-workers.js";
import { batchOf, delivery, outcomes } from "../helpers/engine-batch.js";
import { answerFetch, installFetchRoutes } from "../helpers/fetch-routes.js";
import { sessionClient } from "../helpers/session-client.js";
import { SEARCH_URL } from "../helpers/web-answers.js";
import { serveMonitors } from "../helpers/web-monitors.js";

const { mockGetSession, mockReportError } = vi.hoisted(() => {
  process.env.BASE_URL = "https://api.huglead.com";
  process.env.CONTEXT_DEV_API_KEY = "context-test-key";
  process.env.WEBHOOK_SECRET = "webhook-test-secret";

  return { mockGetSession: vi.fn<() => Promise<unknown>>(), mockReportError: vi.fn() };
});

vi.mock("../../src/lib/auth.js", () => ({
  auth: {
    api: { getSession: async () => ({ headers: new Headers(), response: await mockGetSession() }) },
    handler: vi.fn(),
  },
}));
vi.mock("../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/error-reporting.js")>()),
  reportError: mockReportError,
}));

const { app } = await import("../../src/app.js");
const { prisma, repositories } = await import("@huglead/db");
const { consumeEngineBatch } = await import("../../src/engine/consumer.js");
const { dispatchDueQueries } = await import("../../src/engine/dispatcher.js");
const { signalSources } = await import("../../src/engine/sources/registry.js");
const { subscribeProduct } = await import("../../src/engine/subscriptions.js");
const { usageRecorder } = await import("../../src/engine/usage.js");
const { seedLead, seedTemplates } = await import("../helpers/engine-leads.js");
const { deliverQueryJobs, phraseQuery, resetEngine, seedReadySubscriber, storedQuery } =
  await import("../helpers/engine-source.js");
const { removeSeededTeams, seedUser } = await import("../helpers/team-roster.js");

const web = sessionClient(app, mockGetSession);
const PAID_CALL = {
  provider: "openrouter",
  operation: "profile.write",
  units: 900,
  costMicros: 100_000,
} as const;

async function childCounts(productId: string) {
  const where = { productId };

  return {
    events: await prisma.leadEvent.count({ where: { lead: where } }),
    grades: await prisma.signalGrade.count({ where }),
    leads: await prisma.lead.count({ where }),
    searches: await prisma.productQuery.count({ where }),
    templates: await prisma.messageTemplate.count({ where }),
  };
}

async function seedFullProject(name: string) {
  const product = await seedReadySubscriber(name);
  const lead = await seedLead(product);

  await prisma.product.update({ where: { id: product.id }, data: { slug: name } });
  await seedTemplates(product);
  await repositories.leadEvent.append({
    teamId: product.teamId,
    leadId: lead.id,
    type: "created",
  });
  await subscribeProduct(phraseQuery(product, "clients never pay"));
  await usageRecorder({ productId: product.id })(PAID_CALL);
  return { lead, product };
}

beforeEach(async () => {
  mockReportError.mockClear();
  installFetchRoutes();
  await resetEngine();
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await removeSeededTeams();
});

afterAll(async () => {
  await resetEngine();
  await prisma.$disconnect();
});

describe("DELETE /api/projects/{projectId} (integration)", () => {
  it("deletes what belongs to the project, keeps its cost and what others share", async () => {
    const { lead, product } = await seedFullProject("ledger");
    const other = await seedFullProject("bystander");
    const owner = await seedUser();
    await prisma.teamMember.create({
      data: { teamId: product.teamId, userId: owner.id, role: "owner" },
    });
    await prisma.user.update({ where: { id: owner.id }, data: { lastProductId: product.id } });
    const { query: shared } = await subscribeProduct(phraseQuery(product, "shared search"));
    await subscribeProduct(phraseQuery(other.product, "shared search"));
    const { query: own } = await subscribeProduct({
      ...phraseQuery(product, "hiring a bookkeeper"),
      source: "web",
      kind: "hiring",
    });
    const monitors = serveMonitors(own.id);
    answerFetch(SEARCH_URL, () => Response.json({ results: [] }));
    sentJobs.splice(0, Infinity, { type: "query.poll", queryId: own.id });
    await deliverQueryJobs(signalSources);
    expect([...monitors.left]).toEqual(["mon_1"]);
    const others = await childCounts(other.product.id);
    expect(await childCounts(product.id)).toEqual({ ...others, searches: 3 });
    const costBefore = await prisma.providerUsage.aggregate({ _sum: { costMicros: true } });

    const res = await web(owner, "DELETE", `/projects/${product.id}`);

    expect(res.status).toBe(httpStatus.OK);
    expect(await res.json()).toEqual({ success: true });
    await expect(prisma.product.findUnique({ where: { id: product.id } })).resolves.toBeNull();
    await expect(childCounts(product.id)).resolves.toEqual({
      events: 0,
      grades: 0,
      leads: 0,
      searches: 0,
      templates: 0,
    });
    await expect(childCounts(other.product.id)).resolves.toEqual(others);
    await expect(prisma.user.findUnique({ where: { id: owner.id } })).resolves.toMatchObject({
      lastProductId: null,
    });
    await expect(prisma.signal.count({ where: { id: lead.topSignalId ?? "" } })).resolves.toBe(1);
    await expect(prisma.providerUsage.aggregate({ _sum: { costMicros: true } })).resolves.toEqual(
      costBefore,
    );
    await expect(
      prisma.providerUsage.findMany({
        where: { operation: PAID_CALL.operation },
        orderBy: { productId: "asc" },
      }),
    ).resolves.toMatchObject([{ productId: null }, { productId: other.product.id }]);

    await dispatchDueQueries();

    await expect(storedQuery(shared)).resolves.toMatchObject({ status: "active" });
    await expect(storedQuery(own)).resolves.toMatchObject({
      status: "stopped",
      externalMonitorId: null,
    });
    expect([...monitors.left]).toEqual([]);

    const again = await web(owner, "POST", "/projects", {
      teamId: product.teamId,
      name: "Ledger",
      slug: "ledger",
    });
    expect(again.status).toBe(httpStatus.CREATED);
    expect(mockReportError).not.toHaveBeenCalled();
  });

  it("lets the jobs still queued for the project end without changing or spending anything", async () => {
    const { lead, product } = await seedFullProject("ledger");
    const { productId, queryId } = await prisma.productQuery.findFirstOrThrow();
    const jobs: EngineMessage[] = [
      { type: "profile.build", productId },
      { type: "searches.extend", productId, round: 2, queryIds: [queryId] },
      { type: "signals.grade", productId, signalIds: [lead.topSignalId ?? ""] },
      { type: "lead.enrich", leadId: lead.id },
      { type: "lead.draft", leadId: lead.id },
    ];
    await repositories.product.delete(product.id);
    const tables = async () => [
      await childCounts(product.id),
      await prisma.product.count(),
      await prisma.providerUsage.count(),
      await prisma.person.count(),
    ];
    const before = await tables();
    sentJobs.length = 0;

    await consumeEngineBatch(batchOf(...jobs.map((job) => delivery(randomUUID(), job))));

    expect([...outcomes.values()]).toEqual(jobs.map(() => "acknowledged"));
    await expect(tables()).resolves.toEqual(before);
    expect(sentJobs).toEqual([]);
    expect(mockReportError).not.toHaveBeenCalled();
  });

  it("still records the cost of a paid call that ends after the delete", async () => {
    const { product } = await seedFullProject("ledger");
    const record = usageRecorder({ productId: product.id });
    await repositories.product.delete(product.id);

    await record(PAID_CALL);

    const row = { ...PAID_CALL, productId: null };
    await expect(prisma.providerUsage.findMany()).resolves.toMatchObject([row, row]);
    expect(mockReportError).not.toHaveBeenCalled();
  });
});
