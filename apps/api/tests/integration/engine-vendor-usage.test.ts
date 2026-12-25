import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import { answerFetch, installFetchRoutes, routeFetch } from "../helpers/fetch-routes.js";

const { mockReportError } = vi.hoisted(() => {
  process.env.CONTEXT_DEV_API_KEY = "context-test-key";
  process.env.OPENROUTER_API_KEY = "openrouter-test-key";

  return { mockReportError: vi.fn() };
});

vi.mock("../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/error-reporting.js")>()),
  reportError: mockReportError,
}));

const { prisma } = await import("@huglead/db");
const { usageRecorder } = await import("../../src/engine/usage.js");
const { contextDevClient } = await import("../../src/engine/vendors/context-dev.js");
const { completeStructured } = await import("../../src/engine/vendors/openrouter.js");

const SCRAPE_URL = "https://api.context.dev/v1/web/scrape";
const COMPLETIONS_URL = "https://openrouter.ai/api/v1/chat/completions";

const tag = randomUUID().slice(0, 8);
const organizationId = `vendor-usage-organization-${tag}`;
const productId = `vendor-usage-product-${tag}`;
const queryId = `vendor-usage-query-${tag}`;
const operation = `scrape-${tag}`;

const PageSchema = z.object({ markdown: z.string() });

function scrape(context: { productId?: string; queryId?: string }) {
  return contextDevClient(usageRecorder(context)).request({
    operation,
    method: "POST",
    path: "/web/scrape",
    body: { url: "https://rival.example" },
    schema: PageSchema,
  });
}

function scrapeAnswer(credits: number): Response {
  return Response.json({ markdown: "# Rival" }, { headers: { "X-Credits-Used": String(credits) } });
}

function answerScrape(credits: number): void {
  answerFetch(SCRAPE_URL, () => scrapeAnswer(credits));
}

beforeAll(async () => {
  await prisma.organization.create({
    data: { id: organizationId, name: "Vendor Usage", slug: organizationId },
  });
  await prisma.product.create({
    data: {
      id: productId,
      organizationId,
      url: "https://product.example",
      name: "Product",
      competitors: [],
      painPoints: [],
      exclusions: [],
    },
  });
  await prisma.signalQuery.create({
    data: {
      id: queryId,
      fingerprint: `reddit:asking:${tag}`,
      source: "reddit",
      kind: "asking",
      spec: { type: "phrase", phrase: tag },
      intervalMinutes: 180,
      nextRunAt: new Date("2026-12-24T00:00:00.000Z"),
    },
  });
});

afterAll(async () => {
  await prisma.providerUsage.deleteMany({ where: { operation } });
  await prisma.signalQuery.deleteMany({ where: { id: queryId } });
  await prisma.organization.deleteMany({
    where: { slug: { in: [organizationId, `vendor-usage-deleted-${tag}`] } },
  });
  await prisma.$disconnect();
});

beforeEach(async () => {
  await prisma.providerUsage.deleteMany({ where: { operation } });
  mockReportError.mockClear();
  installFetchRoutes();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("vendor usage on D1 (integration)", () => {
  it("stores what a call cost against the query or product it was made for", async () => {
    answerScrape(3);
    answerFetch(COMPLETIONS_URL, () =>
      Response.json({
        choices: [{ finish_reason: "stop", message: { content: '{"markdown":"# Rival"}' } }],
        usage: { total_tokens: 120, cost: 0.002 },
      }),
    );

    await scrape({ queryId });
    await completeStructured(
      {
        operation,
        model: "example/small-model",
        name: "page",
        schema: PageSchema,
        messages: [{ role: "user", content: "Summarize the page." }],
        maxTokens: 300,
      },
      usageRecorder({ productId }),
    );

    await expect(
      prisma.providerUsage.findMany({ where: { operation }, orderBy: { units: "asc" } }),
    ).resolves.toMatchObject([
      { provider: "context_dev", units: 3, costMicros: 6000, queryId, productId: null },
      { provider: "openrouter", units: 120, costMicros: 2000, queryId: null, productId },
    ]);
  });

  it("stores what a call cost when its product is deleted before the call ends", async () => {
    const { id } = await prisma.product.create({
      data: {
        organization: { create: { name: "Deleted", slug: `vendor-usage-deleted-${tag}` } },
        name: "Deleted",
        competitors: [],
        painPoints: [],
        exclusions: [],
      },
    });
    routeFetch(SCRAPE_URL, async () => {
      await prisma.product.delete({ where: { id } });
      return scrapeAnswer(3);
    });

    await scrape({ productId: id });

    await expect(prisma.providerUsage.findMany({ where: { operation } })).resolves.toMatchObject([
      { provider: "context_dev", units: 3, costMicros: 6000, queryId: null, productId: null },
    ]);
    expect(mockReportError).not.toHaveBeenCalled();
  });

  it("stores nothing for a free call", async () => {
    answerScrape(0);

    await scrape({ queryId });

    await expect(prisma.providerUsage.count({ where: { operation } })).resolves.toBe(0);
    expect(mockReportError).not.toHaveBeenCalled();
  });

  it("reports a row it cannot save, and the call still returns its result", async () => {
    answerScrape(3);

    await expect(scrape({ queryId: `unknown-${tag}` })).resolves.toEqual({
      markdown: "# Rival",
    });

    expect(mockReportError).toHaveBeenCalledExactlyOnceWith(expect.any(Error), {
      extra: expect.objectContaining({ operation, units: 3, costMicros: 6000 }),
    });
    await expect(prisma.providerUsage.count({ where: { operation } })).resolves.toBe(0);
  });
});
