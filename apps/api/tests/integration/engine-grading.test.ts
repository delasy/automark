import { type Prisma, prisma, repositories, type SignalQuery } from "@huglead/db";
import { httpStatus, time } from "@huglead/shared/constants";
import { setTimeout } from "node:timers/promises";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { consumeEngineBatch } from "../../src/engine/consumer.js";
import { enqueue } from "../../src/engine/enqueue.js";
import { profileHash, removePerson } from "../../src/engine/person.js";
import { releaseOverdueGrades, storeSignals } from "../../src/engine/signals.js";
import type { NewSignal } from "../../src/engine/sources/adapter.js";
import { subscribeProduct } from "../../src/engine/subscriptions.js";
import { env } from "../../src/env.js";
import { failNextSend, sentJobs } from "../helpers/cloudflare-workers.js";
import { batchOf, delivery, outcomes } from "../helpers/engine-batch.js";
import { BRAND_URL, vendorFailure } from "../helpers/engine-profile.js";
import {
  deliverGradeJobs,
  deliverQueryJobs,
  gradeJobsOf,
  memorySource,
  newSignal,
  phraseQuery,
  resetEngine,
  seedSubscriber,
  storedQuery,
  type Subscriber,
} from "../helpers/engine-source.js";
import { answerFetch, installFetchRoutes } from "../helpers/fetch-routes.js";
import {
  type AnsweredGrade,
  answerGrades,
  askedTexts,
  gradeFor,
  type GraderRequest,
} from "../helpers/grader.js";
import { COMPLETIONS_URL } from "../helpers/openrouter.js";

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

async function storedSubscription() {
  return prisma.productQuery.findUniqueOrThrow({
    where: { productId_queryId: { productId: product.id, queryId: query.id } },
  });
}

async function gradedCount(): Promise<number> {
  return (await storedSubscription()).gradedCount;
}

async function storedLeads() {
  return prisma.lead.findMany({
    where: { productId: product.id },
    include: { events: true, topSignal: true },
    orderBy: [{ topScore: "desc" }, { personKey: "asc" }],
  });
}

async function storedState() {
  return {
    grades: await storedGrades(),
    leads: await storedLeads(),
    query: await storedQuery(query),
    subscription: await storedSubscription(),
    usage: await prisma.providerUsage.findMany(),
  };
}

function answerByText(grades: Record<string, Partial<AnsweredGrade>>): GraderRequest[] {
  return answerGrades((signals) =>
    signals.flatMap((signal) => {
      const grade = grades[signal.untrusted_text];
      return grade === undefined ? [] : [gradeFor(signal, grade)];
    }),
  );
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
        organizationId: product.organizationId,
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
  vi.restoreAllMocks();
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
    const justInTime = new Date(NOW.getTime() - time.THIRTY_DAYS);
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
        (filterReason) => ({
          filterReason,
          gradedAt: expect.any(Date),
          intent: null,
          score: null,
        }),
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

  it("shows the model the product, its last ten accepted leads and why the last ten were rejected", async () => {
    const accepted = ["contacted", "replied", "meeting", "won"] as const;
    const requests = answerGrades();
    await seedLeads("accepted", 11, (index) => ({
      status: accepted[index % accepted.length],
      ...(index === 9 ? { topSignalId: null } : {}),
    }));
    await seedLeads("rejected", 11, (index) => ({
      status: "rejected",
      rejectionReason: ["A student", "Too small"][index] ?? (index === 10 ? "Too old" : null),
      ...(index === 1 ? { topSignalId: null } : {}),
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
      accepted: Array.from({ length: 9 }, (_, index) => example(`accepted ${String(index)}`)),
      rejected: ["A student", "Too small"],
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
    await expect(storedLeads()).resolves.toHaveLength(18);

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
    expect(mockReportMessage).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining("Add money"),
      "error",
      expect.anything(),
    );
    await expect(gradedCount()).resolves.toBe(1);

    await enqueue({ type: "query.poll", queryId: query.id });
    await deliverQueryJobs(sources);

    await expect(gradeJobsOf(product)).resolves.toEqual([["a"]]);
  });

  it("sends a grade again once its job has been lost for a day", async () => {
    await storeSignals(query, [newSignal("a")], NOW);
    sentJobs.length = 0;

    await releaseOverdueGrades(new Date(NOW.getTime() + time.ONE_DAY - 1));
    await storeSignals(query, [], NOW);
    await expect(gradeJobsOf(product)).resolves.toEqual([]);

    await releaseOverdueGrades(new Date(NOW.getTime() + time.ONE_DAY));
    await storeSignals(query, [], NOW);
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

    expect((await storedGrades()).get("a")).toMatchObject({
      leadId: expect.any(String),
      queryId: null,
      score: 86,
    });
    expect([...outcomes.values()]).toEqual(["acknowledged"]);
  });
});

describe("turning grades into leads on D1 (integration)", () => {
  const PROFILE_URL = "https://x.com/robin_orbit";

  it("makes a lead of each grade of 70 or more, once however often it is delivered", async () => {
    const requests = answerByText({
      strong: { intent: 90, fit: 80 },
      enough: { intent: 70, fit: 70 },
      short: { intent: 69, fit: 70 },
    });
    await prisma.signalQuery.update({ where: { id: query.id }, data: { runsSinceLead: 4 } });
    await storeSignals(
      query,
      ["strong", "enough", "short"].map((text) => newSignal(text, { text })),
      NOW,
    );
    const [job] = sentJobs;

    await deliverGradeJobs();

    const leads = await storedLeads();
    expect(leads).toMatchObject([
      { topScore: 86, status: "new", topSignal: { externalId: "strong" } },
      { topScore: 70, status: "new", topSignal: { externalId: "enough" } },
    ]);
    expect(leads.map(({ events }) => events.map(({ type }) => type))).toEqual([
      ["created"],
      ["created"],
    ]);
    const grades = await storedGrades();
    expect(["strong", "enough"].map((id) => grades.get(id)?.leadId)).toEqual(
      leads.map(({ id }) => id),
    );
    expect(grades.get("short")).toMatchObject({ score: 69, leadId: null });
    expect(new Set(sentJobs)).toEqual(
      new Set(leads.map(({ id }) => ({ type: "lead.enrich", leadId: id }))),
    );
    expect(sentJobs).toHaveLength(2);
    await expect(storedQuery(query)).resolves.toMatchObject({
      leadCount: 2,
      lastLeadAt: expect.any(Date),
      runsSinceLead: 0,
    });
    await expect(storedSubscription()).resolves.toMatchObject({
      gradedCount: 3,
      leadCount: 2,
      lastLeadAt: expect.any(Date),
    });

    const before = await storedState();
    sentJobs.length = 0;
    await consumeEngineBatch(batchOf(delivery("again", job, 2)));

    await expect(storedState()).resolves.toEqual(before);
    expect(sentJobs).toEqual([]);
    expect(requests).toHaveLength(1);
    expect([...outcomes.values()]).toEqual(["acknowledged", "acknowledged"]);
  });

  it("makes no lead of a post the model calls a job ad", async () => {
    answerByText({ ad: { kind: "hiring" }, buyer: {} });

    await deliverSignals(["ad", "buyer"].map((text) => newSignal(text, { text })));

    await expect(storedLeads()).resolves.toMatchObject([{ topSignal: { externalId: "buyer" } }]);
    expect((await storedGrades()).get("ad")).toMatchObject({
      filterReason: "job_ad",
      gradedAt: expect.any(Date),
      score: null,
    });
    await expect(gradedCount()).resolves.toBe(2);
  });

  it("keeps one lead per person, with their best signal, in one batch or several", async () => {
    answerByText({
      first: { intent: 70, fit: 70 },
      better: { intent: 90, fit: 80 },
      best: { intent: 100, fit: 90 },
      weaker: { intent: 80, fit: 80 },
    });
    const byRobin = (text: string) => newSignal(text, { text, authorProfileUrl: PROFILE_URL });

    await deliverSignals([byRobin("first"), byRobin("better")]);
    await expect(storedLeads()).resolves.toMatchObject([
      { topScore: 86, topSignal: { externalId: "better" } },
    ]);
    expect(sentJobs.splice(0)).toHaveLength(1);
    await deliverSignals([byRobin("best")]);
    sentJobs.length = 0;
    await deliverSignals([byRobin("weaker")]);

    const leads = await storedLeads();
    expect(leads).toMatchObject([
      {
        personKey: PROFILE_URL,
        topScore: 96,
        topSignal: { externalId: "best" },
        events: [{ type: "created" }],
      },
    ]);
    const grades = [...(await storedGrades()).values()];
    expect(grades.map(({ leadId }) => leadId)).toEqual(Array.from(grades, () => leads[0]?.id));
    await expect(storedQuery(query)).resolves.toMatchObject({ leadCount: 1 });
    await expect(storedSubscription()).resolves.toMatchObject({ gradedCount: 4, leadCount: 1 });
  });

  it("makes one lead of a post that several accounts share, in one batch or later", async () => {
    answerGrades();
    const words = "any tool that reminds late payers so nobody has to chase them each month";
    const body = `We are a studio of five and lose hours to it, is there ${words}?`;
    const shared = (id: string, text: string, day: number) =>
      newSignal(id, {
        text,
        authorProfileUrl: `https://reddit.com/user/${id}`,
        postedAt: new Date(NOW.getTime() - day * time.ONE_DAY),
      });
    const post = `Late payers\n\n${body}`;

    await deliverSignals([
      shared("robin", post, 1),
      shared("sam", `Late payers\n\n\n*${body}*`, 2),
      shared("brief", "Late payers", 1),
      shared("curt", "Late payers", 2),
    ]);
    await deliverSignals([shared("kim", post, 0), shared("alex", `${post} Thanks!`, 0)]);

    const leads = await storedLeads();
    expect(leads.map(({ personKey }) => personKey).toSorted()).toEqual(
      ["alex", "brief", "curt", "sam"].map((id) => `https://reddit.com/user/${id}`),
    );
    const sam = leads.find(({ personKey }) => personKey.endsWith("sam"));
    const grades = await storedGrades();
    expect(["robin", "sam", "kim"].map((id) => grades.get(id)?.leadId)).toEqual(
      Array.from({ length: 3 }, () => sam?.id),
    );
    const alex = leads.find(({ personKey }) => personKey.endsWith("alex"));
    expect(sentJobs.filter(({ type }) => type === "lead.enrich")).toEqual([
      { type: "lead.enrich", leadId: alex?.id },
    ]);
    await expect(storedQuery(query)).resolves.toMatchObject({ leadCount: 4 });
  });

  it("moves a person's lead to the newer copy of their own post", async () => {
    answerGrades();
    const text =
      "Is there any tool that reminds late payers so nobody at a small studio has to chase them by hand each month?";
    const posted = (id: string, day: number) =>
      newSignal(id, {
        text,
        authorProfileUrl: PROFILE_URL,
        postedAt: new Date(NOW.getTime() - day * time.ONE_DAY),
      });

    await deliverSignals([posted("old", 25), posted("new", 1)]);

    await expect(storedLeads()).resolves.toMatchObject([{ topSignal: { externalId: "new" } }]);
  });

  it("joins the copy of a post that is not the best one of its lead any more", async () => {
    answerGrades();
    const words = "any tool that reminds late payers so nobody has to chase them each month";
    const posted = (id: string, author: string, day: number, start: string) =>
      newSignal(id, {
        text: `${start}, is there ${words}?`,
        authorProfileUrl: `https://reddit.com/user/${author}`,
        postedAt: new Date(NOW.getTime() - day * time.ONE_DAY),
      });

    await deliverSignals([
      posted("first", "robin", 25, "We are a studio of five"),
      posted("better", "robin", 1, "Another month and another unpaid invoice"),
    ]);
    await deliverSignals([posted("copy", "sam", 0, "We are a studio of five")]);

    const leads = await storedLeads();
    expect(leads).toMatchObject([{ topSignal: { externalId: "better" } }]);
    expect((await storedGrades()).get("copy")?.leadId).toBe(leads[0]?.id);
  });

  it("makes one lead when copies of a post are graded at the same moment", async () => {
    answerGrades();
    const text =
      "Is there any tool that reminds late payers so nobody at a small studio has to chase them by hand each month?";
    const copies = ["robin", "sam"].map((id) =>
      newSignal(id, { text, authorProfileUrl: `https://reddit.com/user/${id}` }),
    );

    await Promise.all(copies.map((copy) => storeSignals(query, [copy], NOW)));
    await deliverGradeJobs();

    await expect(storedLeads()).resolves.toHaveLength(1);
  });

  it("makes one lead when a copy is graded while its first post is still being linked", async () => {
    answerGrades((signals) =>
      signals.map((signal) =>
        gradeFor(signal, { intent: signal.untrusted_text.startsWith("Another") ? 100 : 80 }),
      ),
    );
    const words = "any tool that reminds late payers so nobody has to chase them each month";
    const posted = (id: string, author: string, start: string) =>
      newSignal(id, {
        text: `${start}, is there ${words}?`,
        authorProfileUrl: `https://reddit.com/user/${author}`,
      });
    await deliverSignals([posted("better", "robin", "Another month and another unpaid invoice")]);
    sentJobs.length = 0;
    await storeSignals(query, [posted("first", "robin", "We are a studio of five")], NOW);
    await storeSignals(query, [posted("copy", "sam", "We are a studio of five")], NOW);
    const [firstJob, copyJob] = sentJobs.splice(0);
    const { signalGrade } = repositories;
    const linkToLead = signalGrade.linkToLead.bind(signalGrade);
    let copyDelivery: Promise<void> | undefined;
    vi.spyOn(signalGrade, "linkToLead").mockImplementationOnce(async (...input) => {
      copyDelivery = consumeEngineBatch(batchOf(delivery("copy", copyJob)));
      await Promise.race([copyDelivery, setTimeout(time.ONE_SECOND)]);
      await linkToLead(...input);
    });

    await consumeEngineBatch(batchOf(delivery("first", firstJob)));
    await copyDelivery;

    const leads = await storedLeads();
    expect(leads).toMatchObject([{ topSignal: { externalId: "better" } }]);
    const grades = await storedGrades();
    expect(["better", "first", "copy"].map((id) => grades.get(id)?.leadId)).toEqual(
      Array.from({ length: 3 }, () => leads[0]?.id),
    );
    expect([outcomes.get("first"), outcomes.get("copy")]).toEqual(["acknowledged", "acknowledged"]);
  });

  it("makes the lead of a passing grade a day after its job was given up, and asks no model", async () => {
    const requests = answerGrades();
    await storeSignals(query, [newSignal("a")], NOW);
    failNextSend(new Error("queue unavailable"));
    await deliverGradeJobs();
    const { gradedAt } = (await storedGrades()).get("a") ?? {};
    const daysLater = (days: number) => new Date((gradedAt?.getTime() ?? 0) + days * time.ONE_DAY);

    for (const now of [
      new Date(daysLater(1).getTime() - 1),
      new Date(daysLater(7).getTime() + 1),
    ]) {
      await releaseOverdueGrades(now);
      expect(sentJobs).toEqual([]);
    }

    await releaseOverdueGrades(daysLater(1));
    await expect(gradeJobsOf(product)).resolves.toEqual([["a"]]);
    await deliverGradeJobs();

    const leads = await storedLeads();
    expect(leads).toMatchObject([{ topSignal: { externalId: "a" } }]);
    expect((await storedGrades()).get("a")).toMatchObject({ leadId: leads[0]?.id });
    expect(sentJobs.splice(0)).toEqual([{ type: "lead.enrich", leadId: leads[0]?.id }]);
    expect(requests).toHaveLength(1);

    await releaseOverdueGrades(daysLater(2));
    expect(sentJobs).toEqual([]);
  });

  it("sends a lead on after a failed send without asking the model again", async () => {
    const requests = answerGrades();
    await storeSignals(query, [newSignal("a")], NOW);
    const [job] = sentJobs;
    failNextSend(new Error("queue unavailable"));

    await deliverGradeJobs();

    expect([...outcomes.values()]).toEqual([{ retryAfterSeconds: 30 }]);
    expect((await storedGrades()).get("a")).toMatchObject({ score: 86, leadId: null });

    await consumeEngineBatch(batchOf(delivery("again", job, 2)));

    const leads = await storedLeads();
    expect(leads).toMatchObject([{ events: [{ type: "created" }] }]);
    expect(sentJobs).toEqual([{ type: "lead.enrich", leadId: leads[0]?.id }]);
    expect((await storedGrades()).get("a")).toMatchObject({ leadId: leads[0]?.id });
    expect(requests).toHaveLength(1);
    await expect(storedQuery(query)).resolves.toMatchObject({ leadCount: 1 });
  });

  it("finishes the leads of stored grades when the model call fails", async () => {
    answerByText({ graded: {} });
    await storeSignals(
      query,
      ["graded", "unanswered"].map((text) => newSignal(text, { text })),
      NOW,
    );
    const [job] = sentJobs;
    failNextSend(new Error("queue unavailable"));
    await deliverGradeJobs();
    answerFetch(COMPLETIONS_URL, () =>
      Response.json({ error: { code: 402 } }, { status: httpStatus.PAYMENT_REQUIRED }),
    );

    await consumeEngineBatch(batchOf(delivery("again", job, 2)));

    const [lead] = await storedLeads();
    expect(sentJobs).toEqual([{ type: "lead.enrich", leadId: lead?.id }]);
    expect(mockReportMessage).toHaveBeenLastCalledWith(
      expect.stringContaining("Add money"),
      "error",
      expect.anything(),
    );
  });

  it("raises the score of a contacted or rejected lead and keeps the signal its message answers", async () => {
    answerGrades();
    const messages = { direct: { subject: null, text: "Invented draft", templateVersion: 1 } };
    const statuses = ["contacted", "rejected"] as const;
    const profileOf = (status: string) => `https://x.com/${status}_orbit`;

    for (const status of statuses) {
      await seedLeads(status, 1, () => ({ status, personKey: profileOf(status), messages }));
    }

    const before = await storedLeads();

    await deliverSignals(
      statuses.map((status) => newSignal(status, { authorProfileUrl: profileOf(status) })),
    );

    const after = await storedLeads();
    expect(before.map(({ topScore }) => topScore)).toEqual([80, 80]);
    expect(after).toHaveLength(2);
    expect(after).toMatchObject(
      before.map(({ id, status, statusChangedAt }) => ({
        id,
        status,
        statusChangedAt,
        messages,
        events: [],
        topScore: 86,
        topSignal: { externalId: `${status} 0` },
      })),
    );
    expect(sentJobs).toEqual([]);
  });

  it.each([
    ["before grading", () => repositories.removedPerson.add(profileHash(PROFILE_URL))],
    [
      "while the model grades",
      () => {
        answerGrades(async (signals) => {
          await removePerson(PROFILE_URL);
          return signals.map((signal) => gradeFor(signal));
        });
      },
    ],
    [
      "while their lead is made",
      () => {
        const { lead, removedPerson } = repositories;
        const upsertForPerson = lead.upsertForPerson.bind(lead);
        vi.spyOn(lead, "upsertForPerson").mockImplementation(async (...input) => {
          await removedPerson.add(profileHash(PROFILE_URL));
          return upsertForPerson(...input);
        });
      },
    ],
  ])("keeps no lead of a person removed %s", async (_, remove) => {
    answerGrades();
    await storeSignals(
      query,
      [newSignal("theirs", { authorProfileUrl: PROFILE_URL }), newSignal("someone-else")],
      NOW,
    );
    await remove();

    await deliverGradeJobs();

    const leads = await storedLeads();
    expect(leads).toMatchObject([{ topSignal: { externalId: "someone-else" } }]);
    expect(sentJobs).toEqual([{ type: "lead.enrich", leadId: leads[0]?.id }]);
    await expect(prisma.signal.count({ where: { externalId: "theirs" } })).resolves.toBe(0);
    expect([...outcomes.values()]).toEqual(["acknowledged"]);
  });

  it("keeps no lead of a LinkedIn author stored under only a handle and removed meanwhile", async () => {
    await storeSignals(query, [newSignal("theirs")], NOW);
    await prisma.signal.updateMany({ data: { source: "linkedin", authorHandle: "Robin-Example" } });
    answerGrades(async (signals) => {
      await repositories.removedPerson.add(profileHash("https://linkedin.com/in/robin-example"));
      return signals.map((signal) => gradeFor(signal));
    });

    await deliverGradeJobs();

    await expect(storedLeads()).resolves.toEqual([]);
    await expect(prisma.signal.count()).resolves.toBe(0);
    expect(sentJobs).toEqual([]);
  });

  it("keeps no lead of a person removed while making the leads fails", async () => {
    answerGrades();
    const { lead, removedPerson, signal } = repositories;
    const upsertForPerson = lead.upsertForPerson.bind(lead);
    vi.spyOn(lead, "upsertForPerson").mockImplementationOnce(async (...input) => {
      await removedPerson.add(profileHash(PROFILE_URL));
      await upsertForPerson(...input);
      await signal.deleteByAuthorProfileUrls([PROFILE_URL]);
      throw new Error("database unavailable");
    });

    await deliverSignals([newSignal("theirs", { authorProfileUrl: PROFILE_URL })]);

    await expect(storedLeads()).resolves.toEqual([]);
    expect(sentJobs).toEqual([]);
    expect([...outcomes.values()]).toEqual([{ retryAfterSeconds: 30 }]);
  });
});

describe("naming the company behind a web lead on D1 (integration)", () => {
  const LUMEN = { kind: "funding", text: "Lumen raised a seed round" } as const;

  function answerBrand(brand: Record<string, string> | null): Request[] {
    return answerFetch(BRAND_URL, () =>
      Response.json({ brand }, { headers: { "X-Credits-Used": "10" } }),
    );
  }

  function answerCompany(company: string, data: Partial<AnsweredGrade> = {}): void {
    answerGrades((signals) => signals.map((signal) => gradeFor(signal, { company, ...data })));
  }

  beforeEach(async () => {
    env.CONTEXT_DEV_API_KEY = "context-test-key";
    ({ query } = await subscribeProduct(
      { ...phraseQuery(product, "raised a seed round"), source: "web", kind: "funding" },
      NOW,
    ));
  });

  afterEach(() => {
    env.CONTEXT_DEV_API_KEY = undefined;
  });

  it("makes one lead of two articles about one company, with one lookup", async () => {
    answerCompany("Lumen");
    const requests = answerBrand({ domain: "lumen.example", name: "LUMEN" });

    await deliverSignals([
      newSignal("a", LUMEN),
      newSignal("b", { kind: "funding", text: "A seed round for Lumen" }),
    ]);

    expect(requests).toHaveLength(1);
    await expect(requests[0]?.json()).resolves.toEqual({
      type: "by_name",
      name: "Lumen",
      timeoutOpts: { milliseconds: 10_000, behavior: "return-partial" },
    });
    await expect(storedLeads()).resolves.toMatchObject([
      {
        personKey: "company:lumen.example",
        topSignal: { companyDomain: "lumen.example", companyName: "Lumen" },
      },
    ]);
    await expect(
      prisma.providerUsage.findMany({ where: { provider: "context_dev" } }),
    ).resolves.toMatchObject([
      { operation: "signals.company", productId: product.id, units: 10, costMicros: 20_000 },
    ]);
  });

  it.each([
    ["finds another name", () => answerBrand({ domain: "lumen.example", name: "Lumen Labs" }), 0],
    ["finds no website", () => answerBrand({ name: "Lumen" }), 0],
    ["finds nothing", () => answerBrand(null), 0],
    [
      "knows no such name",
      () => answerFetch(BRAND_URL, () => vendorFailure(httpStatus.BAD_REQUEST, "NOT_FOUND")),
      0,
    ],
    [
      "fails",
      () =>
        answerFetch(BRAND_URL, () =>
          vendorFailure(httpStatus.SERVICE_UNAVAILABLE, "INTERNAL_ERROR"),
        ),
      1,
    ],
  ])("keeps the lead without a website when the lookup %s", async (_, answerLookup, reported) => {
    answerCompany("Lumen");
    const requests = answerLookup();

    await deliverSignals([newSignal("a", LUMEN)]);

    const [lead, ...others] = await storedLeads();
    expect(others).toEqual([]);
    expect(lead).toMatchObject({
      personKey: `signal:${String(lead?.topSignalId)}`,
      topSignal: { companyDomain: null, companyName: "Lumen" },
    });
    expect(requests).toHaveLength(1);
    expect(mockReportError).toHaveBeenCalledTimes(reported);
    expect([...outcomes.values()]).toEqual(["acknowledged"]);
  });

  it.each([
    {
      answer: "found no website",
      stored: { companyDomain: null, companyName: "LUMEN" },
      keyOf: (signalId: string) => `signal:${signalId}`,
    },
    {
      answer: "found the website",
      stored: { companyDomain: "lumen.example", companyName: "Lumen" },
      keyOf: () => "company:lumen.example",
    },
  ])("pays for no second lookup when another product's $answer", async ({ keyOf, stored }) => {
    const requests = answerBrand({ domain: "lumen.example", name: "Lumen" });
    answerGrades(async (signals) => {
      await prisma.signal.updateMany({ where: { externalId: "a" }, data: stored });
      return signals.map((signal) => gradeFor(signal, { company: "Lumen" }));
    });

    await deliverSignals([newSignal("a", LUMEN)]);

    expect(requests).toEqual([]);
    const { id = "" } = (await storedGrades()).get("a")?.signal ?? {};
    await expect(storedLeads()).resolves.toMatchObject([
      { personKey: keyOf(id), topSignal: stored },
    ]);
  });

  it("looks up the website of a company with an open job, whose name is known from the start", async () => {
    answerCompany("", { intent: 20 });
    const requests = answerBrand({ domain: "lumen.example", name: "Lumen" });
    ({ query } = await subscribeProduct(
      { ...phraseQuery(product, "studio buyer"), source: "linkedin", kind: "hiring" },
      NOW,
    ));

    await deliverSignals([
      newSignal("job", { kind: "hiring", companyName: "Lumen", text: "Lumen is hiring: Buyer." }),
    ]);

    expect(requests).toHaveLength(1);
    expect((await storedGrades()).get("job")).toMatchObject({
      kind: "hiring",
      whyNow: "Lumen is hiring: Buyer.",
    });
    await expect(storedLeads()).resolves.toMatchObject([
      {
        personKey: "company:lumen.example",
        topSignal: { companyDomain: "lumen.example", companyName: "Lumen" },
      },
    ]);
  });

  it("filters a competitor's own news once its website is known", async () => {
    answerCompany("Orbit Labs");
    answerBrand({ domain: "orbit.example", name: "Orbit Labs" });

    await deliverSignals([
      newSignal("rival", { kind: "funding", text: "Orbit Labs raised a seed round" }),
    ]);

    expect((await storedGrades()).get("rival")).toMatchObject({
      filterReason: "competitor_employee",
      gradedAt: expect.any(Date),
      score: null,
    });
    await expect(storedLeads()).resolves.toEqual([]);
    await expect(gradedCount()).resolves.toBe(1);
  });

  it("looks up no name the vendor refuses, no weak signal and no known website", async () => {
    const longName = "Lumen of the Very Long Company Name";
    const requests = answerBrand({ domain: "lumen.example", name: "Lumen" });

    answerCompany(longName);
    await deliverSignals([
      newSignal("long", { kind: "funding", text: `${longName} raised a seed round` }),
    ]);
    answerCompany("Lumen", { intent: 20, fit: 50 });
    await deliverSignals([newSignal("weak", LUMEN)]);
    answerCompany("Lumen");
    await deliverSignals([newSignal("known", { ...LUMEN, companyDomain: "lumen.example" })]);

    expect(requests).toEqual([]);
    const grades = await storedGrades();
    expect(grades.get("long")?.signal).toMatchObject({
      companyDomain: null,
      companyName: longName,
    });
    expect(grades.get("weak")).toMatchObject({ score: 62, signal: { companyName: null } });
    expect((await storedLeads()).map(({ personKey }) => personKey)).toContain(
      "company:lumen.example",
    );
  });
});
