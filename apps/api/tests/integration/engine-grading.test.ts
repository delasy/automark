import { type Prisma, prisma, type SignalQuery } from "@huglead/db";
import { httpStatus, time } from "@huglead/shared/constants";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { consumeEngineBatch } from "../../src/engine/consumer.js";
import { enqueue } from "../../src/engine/enqueue.js";
import { storeSignals } from "../../src/engine/signals.js";
import type { NewSignal } from "../../src/engine/sources/adapter.js";
import { subscribeProduct } from "../../src/engine/subscriptions.js";
import { env } from "../../src/env.js";
import { sentJobs } from "../helpers/cloudflare-workers.js";
import { batchOf, delivery, outcomes } from "../helpers/engine-batch.js";
import {
  deliverQueryJobs,
  gradeJobsOf,
  memorySource,
  newSignal,
  phraseQuery,
  resetEngine,
  seedSubscriber,
  type Subscriber,
} from "../helpers/engine-source.js";
import { answerFetch, installFetchRoutes } from "../helpers/fetch-routes.js";
import { answerGrades, askedTexts, COMPLETIONS_URL, gradeFor } from "../helpers/grader.js";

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
const PROFILE = {
  name: "Nova Desk",
  url: "https://novadesk.example",
  description: "Notes that never get lost",
  offer: "Free for small teams",
  icp: "Operations leads",
  competitors: [{ name: "Orbit", domain: "orbit.example", linkedinUrl: null }],
  painPoints: ["Lost notes"],
  exclusions: ["homework"],
} satisfies Partial<Prisma.ProductUncheckedCreateInput>;

let product: Subscriber;
let query: SignalQuery;

async function deliverGradeJobs(): Promise<void> {
  const jobs = sentJobs.splice(0);
  await consumeEngineBatch(batchOf(...jobs.map((job) => delivery(randomUUID(), job))));
}

async function deliverSignals(signals: NewSignal[]): Promise<void> {
  await storeSignals(query, signals, NOW);
  await deliverGradeJobs();
}

async function storedGrades() {
  const rows = await prisma.signalGrade.findMany({
    where: { productId: product.id },
    include: { signal: true },
  });

  return new Map(rows.map((row) => [row.signal.externalId, row]));
}

async function gradedCount(): Promise<number> {
  const row = await prisma.productQuery.findUniqueOrThrow({
    where: { productId_queryId: { productId: product.id, queryId: query.id } },
  });

  return row.gradedCount;
}

async function seedLeads(
  prefix: string,
  count: number,
  data: (index: number) => Partial<Prisma.LeadUncheckedCreateInput>,
): Promise<void> {
  for (let index = 0; index < count; index += 1) {
    const id = `${prefix} ${String(index)}`;
    const signal = await prisma.signal.create({
      data: { ...newSignal(id), source: "reddit", text: id, authorHeadline: `Headline of ${id}` },
    });
    await prisma.lead.create({
      data: {
        teamId: product.teamId,
        productId: product.id,
        personKey: id,
        topSignalId: signal.id,
        topScore: 80,
        messages: {},
        statusChangedAt: new Date(NOW.getTime() - index * time.ONE_MINUTE),
        ...data(index),
      },
    });
  }
}

beforeEach(async () => {
  mockReportError.mockClear();
  mockReportMessage.mockClear();
  env.OPENROUTER_API_KEY = "openrouter-test-key";
  installFetchRoutes();
  await resetEngine();
  product = await seedSubscriber("grading");
  await prisma.product.update({ where: { id: product.id }, data: PROFILE });
  ({ query } = await subscribeProduct(phraseQuery(product, "lost notes"), NOW));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

afterAll(async () => {
  await resetEngine();
  await prisma.$disconnect();
});

describe("grading signals on D1 (integration)", () => {
  it("stores the model's grades and filters what cannot be a lead before the model sees it", async () => {
    const requests = answerGrades((signals) =>
      signals.map((signal) =>
        signal.untrusted_text === "strong"
          ? gradeFor(signal, {
              kind: "complaining",
              whyNow: `Lost notes today,\nsee https://notes.example ${"x".repeat(200)}`,
            })
          : gradeFor(signal, { intent: 20, fit: 50, whyNow: "www.notes.example" }),
      ),
    );
    const justInTime = new Date(NOW.getTime() - 2 * time.ONE_WEEK);
    await storeSignals(
      query,
      [
        newSignal("strong", { text: "strong" }),
        newSignal("weak", { text: "weak" }),
        newSignal("aging", { postedAt: justInTime }),
        newSignal("own", { companyDomain: "novadesk.example" }),
        newSignal("rival", { authorHeadline: "Sales at Orbit" }),
        newSignal("excluded", { text: "Need help with my homework" }),
        newSignal("vendor", { text: "Try our notes app, use code NOTES" }),
      ],
      NOW,
    );
    await prisma.signal.updateMany({
      where: { externalId: "aging" },
      data: { postedAt: new Date(justInTime.getTime() - time.ONE_SECOND) },
    });

    await deliverGradeJobs();

    const grades = await storedGrades();
    expect(grades.get("strong")).toMatchObject({
      intent: 90,
      fit: 80,
      score: 86,
      kind: "complaining",
      whyNow: `Lost notes today, see ${"x".repeat(118)}`,
      filterReason: null,
      gradedAt: expect.any(Date),
    });
    expect(grades.get("weak")).toMatchObject({ intent: 20, fit: 50, score: 32, whyNow: null });
    expect(
      ["aging", "own", "rival", "excluded", "vendor"].map((id) => grades.get(id)),
    ).toMatchObject(
      ["too_old", "own_company", "competitor_employee", "excluded_word", "vendor_promotion"].map(
        (filterReason) => ({ filterReason, gradedAt: expect.any(Date), intent: null, score: null }),
      ),
    );
    expect(requests).toHaveLength(1);
    expect(requests.flatMap(askedTexts).toSorted()).toEqual(["strong", "weak"]);
    await expect(gradedCount()).resolves.toBe(7);
    await expect(prisma.providerUsage.findMany()).resolves.toMatchObject([
      {
        provider: "openrouter",
        operation: "signals.grade",
        productId: product.id,
        units: 1200,
        costMicros: 1500,
      },
    ]);
    expect([...outcomes.values()]).toEqual(["acknowledged"]);
  });

  it("asks the model nothing when every signal is filtered", async () => {
    const requests = answerGrades();

    await deliverSignals([newSignal("own", { companyName: "Nova Desk" })]);

    expect(requests).toEqual([]);
    expect([...outcomes.values()]).toEqual(["acknowledged"]);
    await expect(gradedCount()).resolves.toBe(1);
  });

  it("shows the model the product and its last ten accepted and rejected leads", async () => {
    const accepted = ["contacted", "replied", "meeting", "won"] as const;
    const requests = answerGrades();
    await seedLeads("accepted", 11, (index) => ({ status: accepted[index % accepted.length] }));
    await seedLeads("rejected", 11, (index) => ({
      status: "rejected",
      rejectionReason: index === 0 ? "A student" : null,
      ...(index === 9 ? { topSignalId: null } : {}),
    }));
    await seedLeads("untouched", 1, () => ({ status: "new" }));

    await deliverSignals([newSignal("a")]);

    const example = (id: string) => ({
      untrusted_text: id,
      untrusted_headline: `Headline of ${id}`,
    });
    expect(requests).toHaveLength(1);
    expect(requests[0]?.settings).toMatchObject({ model: "deepseek/deepseek-v4.1-flash-1214" });
    expect(requests[0]?.user).toMatchObject({
      product: { ...PROFILE, competitors: ["Orbit"] },
      accepted: Array.from({ length: 10 }, (_, index) => example(`accepted ${String(index)}`)),
      rejected: Array.from({ length: 9 }, (_, index) => ({
        ...example(`rejected ${String(index)}`),
        reason: index === 0 ? "A student" : null,
      })),
    });
  });

  it("stores the 18 grades it got of 20 and asks only for the other 2 on the retry", async () => {
    const requests = answerGrades((signals) =>
      signals.slice(0, 18).map((asked) => gradeFor(asked)),
    );
    await storeSignals(
      query,
      Array.from({ length: 20 }, (_, index) => newSignal(`post-${String(index)}`)),
      NOW,
    );
    const [job] = sentJobs;

    await deliverGradeJobs();

    expect([...outcomes.values()]).toEqual([{ retryAfterSeconds: 30 }]);
    expect(mockReportError).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ message: expect.stringMatching(/\b18\b.*\b20\b/) }),
      expect.anything(),
    );
    await expect(gradedCount()).resolves.toBe(18);

    for (let attempt = 2; attempt <= 3; attempt += 1) {
      await consumeEngineBatch(batchOf(delivery(`attempt-${String(attempt)}`, job, attempt)));
    }

    expect(requests.map((request) => request.user.signals.length)).toEqual([20, 2]);
    await expect(gradedCount()).resolves.toBe(20);
    await expect(prisma.signalGrade.count({ where: { gradedAt: null } })).resolves.toBe(0);
  });

  it("keeps and counts the first answer when two deliveries ask about the same signal", async () => {
    await storeSignals(query, [newSignal("a")], NOW);
    const [job] = sentJobs;
    const requests = answerGrades(async (signals) => {
      const isFirst = requests.length === 1;

      if (isFirst) {
        await consumeEngineBatch(batchOf(delivery("overlapping", job)));
      }

      return signals.map((asked) => gradeFor(asked, { intent: isFirst ? 90 : 20 }));
    });

    await deliverGradeJobs();

    expect(requests).toHaveLength(2);
    expect((await storedGrades()).get("a")).toMatchObject({ intent: 20 });
    await expect(gradedCount()).resolves.toBe(1);
    expect(mockReportError).not.toHaveBeenCalled();
  });

  it("only filters without a key, warns once a day and leaves the rest to the next poll", async () => {
    env.OPENROUTER_API_KEY = undefined;
    const requests = answerGrades();
    const { sources } = memorySource();

    await deliverSignals([newSignal("a"), newSignal("own", { companyName: "Nova Desk" })]);
    await deliverSignals([newSignal("b")]);

    const grades = await storedGrades();
    expect(grades.get("own")).toMatchObject({ filterReason: "own_company" });
    expect(grades.get("a")).toMatchObject({ gradedAt: null, queuedAt: null });
    expect([...outcomes.values()]).toEqual(Array.from(outcomes, () => "acknowledged"));
    expect(mockReportError).not.toHaveBeenCalled();
    expect(mockReportMessage).toHaveBeenCalledExactlyOnceWith(expect.any(String), "warning", {
      extra: { missing: ["OPENROUTER_API_KEY"] },
    });

    await enqueue({ type: "query.poll", queryId: query.id });
    await deliverQueryJobs(sources);

    await expect(gradeJobsOf(product)).resolves.toEqual([["a", "b"]]);
    expect(requests).toEqual([]);
  });

  it("reports a 402 and leaves the signals to the next poll", async () => {
    answerFetch(COMPLETIONS_URL, () =>
      Response.json({ error: { code: 402 } }, { status: httpStatus.PAYMENT_REQUIRED }),
    );
    const { sources } = memorySource();

    await deliverSignals([newSignal("a"), newSignal("own", { companyName: "Nova Desk" })]);

    expect([...outcomes.values()]).toEqual(["acknowledged"]);
    expect(mockReportError).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ name: "VendorError", status: httpStatus.PAYMENT_REQUIRED }),
      expect.anything(),
    );
    await expect(gradedCount()).resolves.toBe(1);

    await enqueue({ type: "query.poll", queryId: query.id });
    await deliverQueryJobs(sources);

    await expect(gradeJobsOf(product)).resolves.toEqual([["a"]]);
  });

  it("does nothing for a product that is paused or gone", async () => {
    const requests = answerGrades();
    await storeSignals(query, [newSignal("a")], NOW);
    await prisma.product.update({ where: { id: product.id }, data: { status: "paused" } });

    await deliverGradeJobs();
    await enqueue({ type: "signals.grade", productId: "gone", signalIds: ["signal-1"] });
    await deliverGradeJobs();

    expect([...outcomes.values()]).toEqual(["acknowledged", "acknowledged"]);
    expect(requests).toEqual([]);
    expect(mockReportError).not.toHaveBeenCalled();
    expect((await storedGrades()).get("a")).toMatchObject({ gradedAt: null });
  });

  it("grades a signal whose query was deleted", async () => {
    answerGrades();
    await storeSignals(query, [newSignal("a")], NOW);
    await prisma.signalQuery.delete({ where: { id: query.id } });

    await deliverGradeJobs();

    expect((await storedGrades()).get("a")).toMatchObject({ queryId: null, score: 86 });
    expect([...outcomes.values()]).toEqual(["acknowledged"]);
  });
});
