import { type BuyingEvent, prisma, repositories, type SignalQuery } from "@huglead/db";
import { httpStatus, time } from "@huglead/shared/constants";
import fc from "fast-check";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import { consumeEngineBatch } from "../../src/engine/consumer.js";
import { startEventRead } from "../../src/engine/event-read.js";
import { statedDetails } from "../../src/engine/grading/stated-details.js";
import { planMissingEvents } from "../../src/engine/missing-events.js";
import { subscribeProduct } from "../../src/engine/subscriptions.js";
import { env } from "../../src/env.js";
import { reportError, reportMessage } from "../../src/lib/error-reporting.js";
import { sentJobs } from "../helpers/cloudflare-workers.js";
import { batchOf, delivery, outcomes } from "../helpers/engine-batch.js";
import { poll, storedIds } from "../helpers/engine-poll.js";
import {
  resetEngine,
  seedReadySubscriber,
  storedQuery,
  type Subscriber,
} from "../helpers/engine-source.js";
import { answerFetch, installFetchRoutes, routeFetch } from "../helpers/fetch-routes.js";
import { completion, CompletionRequestSchema, COMPLETIONS_URL } from "../helpers/openrouter.js";

vi.mock("../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/error-reporting.js")>()),
  reportError: vi.fn(),
  reportMessage: vi.fn(),
}));

const NOW = new Date("2026-12-24T12:00:00.000Z");
const PEOPLE_URL = "https://treg.to/call/contactout.people.search";
const JOBS_URL = "https://treg.to/call/harvestapi.linkedin.search.jobs";
const MODEL_COST_MICROS = 100_000;

const PLAN = {
  titles: ["Head of Sales", "VP (Sales)"],
  industries: ["Retail"],
  company_sizes: ["11_50"],
  locations: ["Portugal"],
  opening: "Sales Manager",
  funding_news: ["retail startup raises funding", "funding"],
};

type PeopleSpec = Extract<SignalQuery["spec"], { type: "people" }>;

let product: Subscriber;

function role(data: object = {}) {
  return {
    title: "Head of Sales",
    company_name: "Tern Labs",
    domain: "tern.example",
    is_current: true,
    start_date_year: 2026,
    start_date_month: 11,
    end_date_year: null,
    end_date_month: null,
    ...data,
  };
}

function person(id: string, data: object = {}) {
  return {
    li_vanity: id,
    full_name: "Robin Example",
    title: "Head of Sales",
    headline: "Selling to shops",
    company: {
      name: "Tern Labs",
      domain: "tern.example",
      size: 50,
      country: "Portugal",
      industry: "Retail",
    },
    location: "Porto, Portugal",
    experience: [role()],
    contact_availability: { personal_email: true, work_email: true, phone: true },
    contact_info: { emails: ["robin@tern.example"], phones: ["+123456789"] },
    ...data,
  };
}

function peopleAnswer(people: readonly ReturnType<typeof person>[], total: number) {
  return {
    status_code: httpStatus.OK,
    metadata: { page: 1, page_size: 15, total_results: total },
    profiles:
      people.length === 0
        ? []
        : Object.fromEntries(
            people.map((found) => [`https://linkedin.com/in/${found.li_vanity}`, found]),
          ),
  };
}

function peopleNamed(prefix: string, count: number) {
  return Array.from({ length: count }, (_, index) => person(`${prefix}-${String(index)}`));
}

function answerPeople(
  people: readonly ReturnType<typeof person>[],
  total = people.length,
): Request[] {
  return answerFetch(PEOPLE_URL, () =>
    Response.json(peopleAnswer(people, total), {
      headers: { "X-Treg-Cost-Micro": String(people.length * 20_000) },
    }),
  );
}

function opening(id: number, data: object = {}) {
  return {
    id: String(id),
    url: `https://www.linkedin.com/jobs/view/${String(id)}`,
    title: "Sales Manager",
    postedDate: "2026-12-20T08:00:00.000Z",
    company: {
      name: "Tern Labs",
      universalName: "tern-labs",
      linkedinUrl: "https://www.linkedin.com/company/tern-labs",
    },
    location: { linkedinText: "Porto, Portugal" },
    easyApply: true,
    ...data,
  };
}

function answerJobs(...pages: ReturnType<typeof opening>[][]): Request[] {
  const requests: Request[] = [];

  for (const page of [1, 2]) {
    const params = new URLSearchParams({
      search: "sales manager",
      location: "Portugal",
      sortBy: "date",
      postedLimit: "month",
      page: String(page),
    });
    routeFetch(`${JOBS_URL}?${params.toString()}`, async (request) => {
      requests.push(request);
      return Response.json(
        { elements: pages[page - 1] ?? [], status: "ok" },
        { headers: { "X-Treg-Cost-Micro": "1000" } },
      );
    });
  }

  return requests;
}

function answerPlan(plan: object = PLAN): unknown[] {
  const inputs: unknown[] = [];

  routeFetch(COMPLETIONS_URL, async (request) => {
    const { messages } = CompletionRequestSchema.parse(await request.json());
    inputs.push(JSON.parse(messages[1].content));
    return completion(plan, { total_tokens: 900, cost: MODEL_COST_MICROS / 1_000_000 });
  });

  return inputs;
}

async function track(...trackedEvents: BuyingEvent[]): Promise<void> {
  await prisma.product.update({ where: { id: product.id }, data: { trackedEvents } });
}

async function planEvents(): Promise<unknown[]> {
  outcomes.clear();
  sentJobs.length = 0;
  await consumeEngineBatch(
    batchOf(delivery(randomUUID(), { type: "events.plan", productId: product.id })),
  );
  return [...outcomes.values()];
}

async function liveSearches() {
  const searches = await prisma.productQuery.findMany({
    where: { productId: product.id, droppedAt: null },
    include: { query: true },
    orderBy: { query: { fingerprint: "asc" } },
  });
  return searches.map(({ query: { kind, source, spec } }) => ({ kind, source, spec }));
}

function peopleSpec(data: Partial<PeopleSpec> = {}): PeopleSpec {
  return {
    type: "people",
    productId: product.id,
    event: "job_change",
    titles: ["head of sales"],
    industries: ["Retail"],
    companySizes: [],
    locations: ["Portugal"],
    ...data,
  };
}

async function subscribePeople(
  event: "decision_maker" | "job_change" = "job_change",
): Promise<SignalQuery> {
  await track(event);
  const { query } = await subscribeProduct({
    product,
    source: "linkedin",
    kind: "job_change",
    spec: peopleSpec(event === "job_change" ? {} : { event, titles: [] }),
  });
  sentJobs.length = 0;
  return query;
}

async function subscribeJobs(...events: BuyingEvent[]): Promise<SignalQuery> {
  await track(...events);
  const { query } = await subscribeProduct({
    product,
    source: "linkedin",
    kind: "hiring",
    spec: { type: "jobs", productId: product.id, search: "sales manager", location: "Portugal" },
  });
  sentJobs.length = 0;
  return query;
}

async function pollNextWeek(query: SignalQuery): Promise<unknown> {
  vi.setSystemTime(Date.now() + time.ONE_WEEK);
  await prisma.signalQuery.update({ where: { id: query.id }, data: { nextRunAt: new Date() } });
  return poll(query);
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  env.OPENROUTER_API_KEY = "openrouter-test-key";
  env.TREG_TOKEN = "treg-test-token";
  await resetEngine();
  installFetchRoutes();
  product = await seedReadySubscriber("events");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

afterAll(async () => {
  await resetEngine();
  await prisma.$disconnect();
});

describe("people in a new role on D1 (integration)", () => {
  it("states who started where and when, asking for no contact details", async () => {
    const query = await subscribePeople();
    const requests = answerPeople([person("robin-example")]);

    await expect(poll(query)).resolves.toBe("acknowledged");

    await expect(prisma.signal.findMany()).resolves.toMatchObject([
      {
        externalId: "role:robin-example:2026-11",
        source: "linkedin",
        kind: "job_change",
        url: "https://linkedin.com/in/robin-example",
        authorName: "Robin Example",
        authorHandle: "robin-example",
        authorProfileUrl: "https://linkedin.com/in/robin-example",
        authorHeadline: "Selling to shops",
        companyName: "Tern Labs",
        companyDomain: "tern.example",
        text: "Started as Head of Sales at Tern Labs in November 2026.\nTern Labs: Retail, 50 employees, Portugal.\nBased in Porto, Portugal.",
        postedAt: NOW,
      },
    ]);
    expect((await prisma.signal.findMany()).map(statedDetails)).toEqual([
      { industry: "Retail", location: "Porto, Portugal" },
    ]);
    expect(requests).toHaveLength(1);
    expect(requests[0]?.headers.get("x-treg-route-max-cost")).toBe("0.3");
    await expect(requests[0]?.json()).resolves.toEqual({
      job_title: ["head of sales"],
      industry: ["Retail"],
      location: ["Portugal"],
      recently_changed_jobs: true,
      detailed_experience: true,
      reveal_info: false,
      page: 1,
      page_size: 15,
    });
    await expect(prisma.providerUsage.findMany()).resolves.toMatchObject([
      { provider: "treg", productId: product.id, queryId: query.id, costMicros: 20_000 },
    ]);
  });

  it("looks for decision-makers by senior level, in smaller pages", async () => {
    const query = await subscribePeople("decision_maker");
    const requests = answerPeople([]);

    await expect(poll(query)).resolves.toBe("acknowledged");

    expect(requests[0]?.headers.get("x-treg-route-max-cost")).toBe("0.2");
    const body: unknown = await requests[0]?.json();
    expect(body).toMatchObject({
      seniority: ["Owner / Founder", "CXO", "Partner", "VP", "Head", "Director"],
      reveal_info: false,
      page_size: 10,
    });
    expect(body).not.toHaveProperty("job_title");
  });

  it("keeps only a current role with a month of the last 90 days, the newest one", async () => {
    const query = await subscribePeople();
    const roles: Record<string, object[]> = {
      "no-month": [role({ start_date_month: null })],
      "no-year": [role({ start_date_year: undefined })],
      "no-company": [role({ company_name: "" })],
      "no-such-month": [role({ start_date_month: 13 })],
      "old-role": [role({ start_date_month: 8 })],
      "last-year": [role({ start_date_year: 2025, start_date_month: 12 })],
      "next-month": [role({ start_date_year: 2027, start_date_month: 1 })],
      "left-again": [role({ is_current: false })],
      "just-in-time": [role({ start_date_year: "2026", start_date_month: "9" })],
      "two-roles": [role({ start_date_month: 10 }), role({ start_date_month: 12 })],
      "plain-text": ["Head of Sales at Tern Labs in 2026 - Present"].map((text) => Object(text)),
    };
    answerPeople(Object.entries(roles).map(([id, experience]) => person(id, { experience })));

    await expect(poll(query)).resolves.toBe("acknowledged");

    await expect(storedIds()).resolves.toEqual([
      "role:just-in-time:2026-09",
      "role:two-roles:2026-12",
    ]);
  });

  it("states only what the profile tells", async () => {
    const query = await subscribePeople();
    const unknown = { headline: null, location: null };
    answerPeople([
      person("no-company", { ...unknown, company: null, experience: [role({ domain: null })] }),
      person("other-company", { company: { name: "Lark" }, experience: [role({ domain: null })] }),
      person("no-size", {
        company: { name: "Tern Labs", domain: "tern.example", industry: "Retail" },
        experience: [role({ domain: null })],
      }),
      person("bare", { ...unknown, company: { name: "Tern Labs" } }),
    ]);

    await poll(query);

    const started = "Started as Head of Sales at Tern Labs in November 2026.";
    await expect(
      prisma.signal.findMany({ orderBy: { authorHandle: "asc" } }),
    ).resolves.toMatchObject([
      { authorHandle: "bare", companyDomain: "tern.example", text: started },
      {
        authorHandle: "no-company",
        authorHeadline: "Head of Sales at Tern Labs",
        companyDomain: null,
        text: started,
      },
      {
        authorHandle: "no-size",
        companyDomain: "tern.example",
        text: `${started}\nTern Labs: Retail.\nBased in Porto, Portugal.`,
      },
      {
        authorHandle: "other-company",
        companyDomain: null,
        text: `${started}\nBased in Porto, Portugal.`,
      },
    ]);
  });

  it("starts over after a page without an answer, or a short one when the total is unknown", async () => {
    const query = await subscribePeople();
    const cursorAfter = async (answer: () => Response) => {
      answerFetch(PEOPLE_URL, answer);
      await pollNextWeek(query);
      return (await storedQuery(query)).cursor;
    };
    const page = (count: number) => () => {
      const { profiles } = peopleAnswer(peopleNamed("someone", count), count);
      return Response.json({ metadata: {}, profiles });
    };

    await expect(cursorAfter(page(15))).resolves.toBe("2");
    await expect(cursorAfter(page(14))).resolves.toBe("1");
    await expect(cursorAfter(page(15))).resolves.toBe("2");
    await expect(
      cursorAfter(() => Response.json({}, { headers: { "X-Treg-Result-State": "empty" } })),
    ).resolves.toBe("1");
  });

  it("reads the next page each week, also after a page short of people, and starts over at the end", async () => {
    const query = await subscribePeople();
    const pages: unknown[] = [];

    for (const count of [15, 14, 3, 1]) {
      const requests = answerPeople(peopleNamed(`page-${String(pages.length)}`, count), 33);
      await expect(pollNextWeek(query)).resolves.toBe("acknowledged");
      pages.push(((await requests[0]?.json()) as { page: number }).page);
    }

    expect(pages).toEqual([1, 2, 3, 1]);
    await expect(storedQuery(query)).resolves.toMatchObject({ cursor: "2", failureCount: 0 });
    await expect(prisma.signal.count()).resolves.toBe(33);
  });

  it("stays on its page after an outage", async () => {
    const query = await subscribePeople();
    answerPeople(peopleNamed("first", 15), 40);
    await poll(query);
    answerFetch(PEOPLE_URL, () => Response.json({}, { status: httpStatus.BAD_GATEWAY }));

    await pollNextWeek(query);

    await expect(storedQuery(query)).resolves.toMatchObject({ cursor: "2", failureCount: 1 });
  });

  it("asks nothing once the event is off or the product is not ready", async () => {
    const query = await subscribePeople();
    const requests = answerPeople([person("robin-example")]);

    await track("decision_maker");
    await expect(poll(query)).resolves.toBe("acknowledged");
    await track("job_change");
    await prisma.product.update({ where: { id: product.id }, data: { status: "building" } });
    await expect(poll(query)).resolves.toBe("acknowledged");

    expect(requests).toEqual([]);
  });

  it("stays weekly and counts what the organization spent on the event in 30 days", async () => {
    const query = await subscribePeople();
    const requests = answerPeople([]);
    const spent = {
      provider: "treg",
      operation: "contactout.people.search:job_change",
      units: 1,
      productId: product.id,
      createdAt: new Date(NOW.getTime() - 29 * time.ONE_DAY),
    } as const;
    await prisma.providerUsage.create({ data: { ...spent, costMicros: 1_200_001 } });

    await expect(poll(query)).resolves.toBe("acknowledged");
    expect(requests).toEqual([]);

    await prisma.providerUsage.updateMany({ data: { costMicros: 1_200_000 } });
    await expect(poll(query)).resolves.toBe("acknowledged");
    expect(requests).toHaveLength(1);
    expect(query.intervalMinutes * time.ONE_MINUTE).toBe(time.ONE_WEEK);
  });

  it("counts the full ceiling of a call that got no answer until a paid answer tells its cost", async () => {
    const query = await subscribePeople();
    const costs = async () => {
      const rows = await prisma.providerUsage.findMany({ orderBy: { createdAt: "asc" } });
      return rows.map(({ costMicros }) => costMicros);
    };
    routeFetch(PEOPLE_URL, async () => {
      throw new TypeError("connection lost");
    });

    await poll(query);
    await expect(costs()).resolves.toEqual([300_000]);

    answerFetch(PEOPLE_URL, () => Response.json({}, { status: httpStatus.BAD_GATEWAY }));
    await poll(query);
    await expect(costs()).resolves.toEqual([300_000]);

    answerPeople(peopleNamed("later", 2));
    await poll(query);
    await expect(costs()).resolves.toEqual([40_000]);
  });

  it("keeps the full ceiling and the people when the cost cannot be stored", async () => {
    const query = await subscribePeople();
    const failure = new Error("storage is down");
    answerPeople([person("robin-example")]);
    vi.spyOn(repositories.providerUsage, "settleCost").mockRejectedValueOnce(failure);

    await expect(poll(query)).resolves.toBe("acknowledged");

    await expect(storedIds()).resolves.toEqual(["role:robin-example:2026-11"]);
    await expect(prisma.providerUsage.findMany()).resolves.toMatchObject([{ costMicros: 300_000 }]);
    expect(reportError).toHaveBeenCalledWith(failure, expect.anything());
  });

  it("counts both pages when one run is delivered again after its page was stored", async () => {
    const query = await subscribePeople();
    answerPeople(peopleNamed("first", 15), 40);
    await poll(query);
    answerPeople(peopleNamed("second", 10), 40);
    await poll(query);

    await expect(
      prisma.providerUsage.findMany({ orderBy: { costMicros: "asc" } }),
    ).resolves.toMatchObject([{ costMicros: 200_000 }, { costMicros: 300_000 }]);
  });

  it(
    "never lets the calls of 30 days cost more than the monthly ceiling, also when two run at once, repeat or get no answer",
    { timeout: 30 * time.ONE_SECOND },
    async () => {
      const first = await subscribePeople();
      const { query: second } = await subscribeProduct({
        product,
        source: "linkedin",
        kind: "job_change",
        spec: peopleSpec({ locations: ["Spain"] }),
      });
      const budget = { calls: 1, maxCostMicros: 300_000, monthlyMaxMicros: 1_500_000 };
      const attempt = fc.record({
        costMicros: fc.integer({ min: 0, max: budget.maxCostMicros }),
        outcome: fc.constantFrom("answered", "lost", "refused"),
      });
      const attempts = fc.array(attempt, { minLength: 1, maxLength: 3 });
      const step = fc.record({
        waitDays: fc.integer({ min: 0, max: 12 }),
        runs: fc.tuple(attempts, fc.option(attempts, { nil: [] })),
      });

      let at = NOW.getTime();

      await fc.assert(
        fc.asyncProperty(fc.array(step, { minLength: 5, maxLength: 7 }), async (steps) => {
          const operation = `property:${randomUUID()}`;
          const paid = new Map<string, { at: number; costMicros: number }>();
          const startedAt: number[] = [];

          const run = async (
            { id }: SignalQuery,
            tries: readonly { costMicros: number; outcome: string }[],
          ) => {
            const endpoint = `contactout.people.search.${id}`;
            let isStarted = false;

            for (const { costMicros, outcome } of tries) {
              routeFetch(`https://treg.to/call/${endpoint}`, async ({ headers }) => {
                const key = headers.get("Idempotency-Key") ?? "";
                const before = paid.get(key);

                if (outcome === "refused") {
                  return Response.json({}, { status: httpStatus.SERVICE_UNAVAILABLE });
                }

                paid.set(key, before ?? { at, costMicros });

                if (outcome === "lost") {
                  throw new TypeError("connection lost");
                }

                return Response.json(
                  {},
                  {
                    headers: before
                      ? { "X-Treg-Cost-Micro": "0", "X-Treg-Idempotent-Replay": "true" }
                      : { "X-Treg-Cost-Micro": String(costMicros) },
                  },
                );
              });

              const read = await startEventRead(
                { id, nextRunAt: new Date(at) },
                { ...budget, events: ["job_change"], item: 1, operation, productId: product.id },
              );

              if (read !== null) {
                isStarted = true;
                await Promise.allSettled([
                  read.treg.request({
                    endpoint,
                    method: "POST",
                    params: {},
                    maxCostUsd: 0.3,
                    item: 1,
                    schema: z.unknown(),
                  }),
                ]);
              }
            }

            return isStarted ? [at] : [];
          };

          for (const { runs, waitDays } of steps) {
            at += waitDays * time.ONE_DAY + 1;
            vi.setSystemTime(at);
            const isInMonth = (moment: number) => moment >= at - time.THIRTY_DAYS;
            const runsBefore = startedAt.filter(isInMonth).length;
            const [one, two] = await Promise.all([run(first, runs[0]), run(second, runs[1])]);
            startedAt.push(...one, ...two);

            const spent = [...paid.values()]
              .filter((call) => isInMonth(call.at))
              .reduce((total, call) => total + call.costMicros, 0);
            expect(spent).toBeLessThanOrEqual(budget.monthlyMaxMicros);
            expect(one.length + two.length > 0 || runsBefore >= 5).toBe(true);
          }
        }),
        { numRuns: 5 },
      );
    },
  );
});

describe("companies with open jobs on D1 (integration)", () => {
  it("states each new job once, one per company, from two pages", async () => {
    const query = await subscribeJobs("job_opening");
    const lark = { name: "Lark", universalName: null, linkedinUrl: null };
    const requests = answerJobs(
      [opening(1), opening(2, { title: "Buyer" })],
      [
        opening(3, { company: lark, location: null }),
        opening(4, { postedDate: "2026-11-01T00:00:00.000Z", company: { ...lark, name: "Old" } }),
        opening(5, { company: null }),
      ],
    );

    await expect(poll(query)).resolves.toBe("acknowledged");

    await expect(prisma.signal.findMany({ orderBy: { externalId: "asc" } })).resolves.toMatchObject(
      [
        {
          externalId: "job:1",
          kind: "hiring",
          url: "https://www.linkedin.com/jobs/view/1",
          authorName: null,
          companyName: "Tern Labs",
          companyDomain: null,
          text: "Tern Labs is hiring: Sales Manager (Porto, Portugal).",
          parentUrl: "https://www.linkedin.com/company/tern-labs",
          postedAt: new Date("2026-12-20T08:00:00.000Z"),
        },
        { externalId: "job:3", companyName: "Lark", text: "Lark is hiring: Sales Manager." },
      ],
    );
    expect(requests.map(({ headers }) => headers.get("x-treg-route-max-cost"))).toEqual([
      "0.001",
      "0.001",
    ]);

    await expect(poll(query)).resolves.toBe("acknowledged");
    await expect(storedIds()).resolves.toEqual(["job:1", "job:3"]);
  });

  it("looks everywhere without a place, and asks nothing once its events are off", async () => {
    await track("job_opening");
    const { query } = await subscribeProduct({
      product,
      source: "linkedin",
      kind: "hiring",
      spec: { type: "jobs", productId: product.id, search: "buyer", location: null },
    });
    sentJobs.length = 0;
    const requests = answerFetch(
      `${JOBS_URL}?search=buyer&sortBy=date&postedLimit=month&page=1`,
      () => Response.json({ elements: [] }),
    );

    await expect(poll(query)).resolves.toBe("acknowledged");
    expect(requests).toHaveLength(1);

    await track("funding");
    await expect(poll(query)).resolves.toBe("acknowledged");
    expect(requests).toHaveLength(1);
  });

  it("tells of every company on the two pages", async () => {
    const query = await subscribeJobs("job_opening");
    const jobs = Array.from({ length: 50 }, (_, index) =>
      opening(100 + index, {
        company: { name: `Shop ${String(index)}`, universalName: null, linkedinUrl: null },
      }),
    );
    answerJobs(jobs.slice(0, 25), jobs.slice(25));

    await poll(query);

    await expect(prisma.signal.count()).resolves.toBe(50);
  });

  it("tells once that a company passed three different jobs, counting earlier weeks", async () => {
    const query = await subscribeJobs("hiring_surge");
    answerJobs([opening(1), opening(2), opening(3, { title: "Buyer" })]);
    await poll(query);
    await expect(storedIds()).resolves.toEqual([]);

    answerJobs([opening(4, { title: "Store Manager" }), opening(1)]);
    await pollNextWeek(query);
    answerJobs([opening(5, { title: "Cashier", postedDate: "2027-01-05T08:00:00.000Z" })]);
    await pollNextWeek(query);

    await expect(prisma.signal.findMany()).resolves.toMatchObject([
      {
        externalId: "roles:tern-labs:4",
        kind: "hiring",
        text: "Hiring for several roles at Tern Labs: Sales Manager, Buyer and 1 more.\nPosted in the last 30 days: Sales Manager, Buyer, Store Manager.",
      },
    ]);
  });

  it("replaces the single job by the several roles when both events are on", async () => {
    const query = await subscribeJobs("job_opening", "hiring_surge");
    answerJobs([opening(1), opening(2, { title: "Buyer" }), opening(3, { title: "Cashier" })]);

    await poll(query);

    await expect(storedIds()).resolves.toEqual(["roles:tern-labs:1"]);
  });
});

describe("switching events on and off on D1 (integration)", () => {
  const news = { source: "web", kind: "funding" } as const;

  it("starts nothing and keeps the web news while nobody chose", async () => {
    const inputs = answerPlan();
    const spec = { type: "phrase", phrase: "studio raises funding" } as const;
    await subscribeProduct({ product, ...news, spec });

    await expect(planEvents()).resolves.toEqual(["acknowledged"]);

    expect(inputs).toEqual([]);
    await expect(liveSearches()).resolves.toEqual([{ ...news, spec }]);
  });

  it("starts the searches of every chosen event once, with clean filters", async () => {
    const inputs = answerPlan();
    await track("job_change", "decision_maker", "funding", "job_opening", "hiring_surge");

    await expect(planEvents()).resolves.toEqual(["acknowledged"]);
    const searches = await liveSearches();
    await expect(planEvents()).resolves.toEqual(["acknowledged"]);

    const filters = {
      productId: product.id,
      industries: ["Retail"],
      companySizes: ["11_50"],
      locations: ["Portugal"],
    };
    expect(searches).toHaveLength(4);
    expect(searches).toEqual(
      expect.arrayContaining([
        {
          source: "linkedin",
          kind: "job_change",
          spec: {
            type: "people",
            event: "job_change",
            titles: ["head of sales", "vp sales"],
            ...filters,
          },
        },
        {
          source: "linkedin",
          kind: "job_change",
          spec: { type: "people", event: "decision_maker", titles: [], ...filters },
        },
        {
          source: "linkedin",
          kind: "hiring",
          spec: {
            type: "jobs",
            productId: product.id,
            search: "sales manager",
            location: "Portugal",
          },
        },
        { ...news, spec: { type: "phrase", phrase: "retail startup raises funding" } },
      ]),
    );
    expect(inputs).toHaveLength(1);
    await expect(liveSearches()).resolves.toEqual(searches);
  });

  it("takes the founder's own titles and places over the model's", async () => {
    answerPlan();
    await prisma.product.update({
      where: { id: product.id },
      data: { targetTitles: ["Store Owner"], targetLocations: ["Spain"] },
    });
    await track("job_change");

    await planEvents();

    await expect(liveSearches()).resolves.toMatchObject([
      { spec: { titles: ["store owner"], locations: ["Spain"] } },
    ]);
  });

  it("stops the searches of an event that is switched off, its web news included", async () => {
    answerPlan();
    await track("job_change", "funding");
    await planEvents();
    await subscribeProduct({
      product,
      source: "web",
      kind: "hiring",
      spec: { type: "phrase", phrase: "shops hiring buyers" },
    });
    const launch = {
      source: "web",
      kind: "launch",
      spec: { type: "phrase", phrase: "shop opens online" },
    } as const;
    await subscribeProduct({ product, ...launch });

    await track();
    await expect(planEvents()).resolves.toEqual(["acknowledged"]);

    await expect(liveSearches()).resolves.toEqual([launch]);
  });

  it("starts no search for an event switched off while the model was planning", async () => {
    routeFetch(COMPLETIONS_URL, async () => {
      await track("decision_maker");
      return completion(PLAN, { total_tokens: 900, cost: 0.1 });
    });
    await track("job_change", "decision_maker");

    await expect(planEvents()).resolves.toEqual(["acknowledged"]);

    await expect(liveSearches()).resolves.toMatchObject([{ spec: { event: "decision_maker" } }]);
  });

  it("starts one search per event when two changes are handled at the same moment", async () => {
    await track("job_change");
    const message = { type: "events.plan", productId: product.id } as const;
    let plans = 0;
    routeFetch(COMPLETIONS_URL, async () => {
      plans += 1;
      sentJobs.length = 0;

      if (plans === 1) {
        await consumeEngineBatch(batchOf(delivery("overlapping", message)));
        expect(sentJobs).toEqual([message]);
      }

      return completion(
        { ...PLAN, locations: [`Country ${String(plans)}`] },
        { total_tokens: 900, cost: 0.1 },
      );
    });

    await planEvents();
    await planEvents();

    expect(plans).toBe(1);
    await expect(liveSearches()).resolves.toHaveLength(1);
  });

  it("are planned again the next day only for a paying product that misses a search it chose", async () => {
    const seedTracking = async (name: string, ...trackedEvents: BuyingEvent[]) => {
      const seeded = await seedReadySubscriber(name);
      return prisma.product.update({ where: { id: seeded.id }, data: { trackedEvents } });
    };
    await track("job_change", "funding");
    const complete = await seedTracking("complete", "job_change");
    await subscribeProduct({
      product: complete,
      source: "linkedin",
      kind: "job_change",
      spec: peopleSpec({ productId: complete.id }),
    });
    const unpaid = await seedTracking("unpaid", "job_change");
    await prisma.organizationSubscription.update({
      where: { organizationId: unpaid.organizationId },
      data: { status: "canceled" },
    });
    const paused = await seedTracking("paused", "job_change");
    await prisma.product.update({ where: { id: paused.id }, data: { status: "paused" } });
    await seedTracking("none");
    await seedReadySubscriber("undecided");
    sentJobs.length = 0;

    await planMissingEvents();

    expect(sentJobs).toEqual([
      { type: "events.plan", events: ["job_change", "funding"], productId: product.id },
    ]);
  });

  it("are not planned again the next day for funding news that was stopped, other events are", async () => {
    answerPlan();
    await track("funding");
    const stopped = await subscribeProduct({
      product,
      ...news,
      spec: { type: "phrase", phrase: "studio raises funding" },
    });
    await prisma.productQuery.updateMany({
      where: { productId: product.id, queryId: stopped.query.id },
      data: { droppedAt: NOW },
    });
    sentJobs.length = 0;

    await planMissingEvents();
    expect(sentJobs).toEqual([]);

    await track("funding", "job_change");
    await planMissingEvents();
    const messages = sentJobs.splice(0);
    await consumeEngineBatch(
      batchOf(...messages.map((message) => delivery(randomUUID(), message))),
    );

    expect(messages).toHaveLength(1);
    await expect(liveSearches()).resolves.toMatchObject([{ spec: { event: "job_change" } }]);
  });

  it("plans nothing for a product that is not ready", async () => {
    const inputs = answerPlan();
    await track("job_change");
    await prisma.product.update({ where: { id: product.id }, data: { status: "building" } });

    await expect(planEvents()).resolves.toEqual(["acknowledged"]);

    expect(inputs).toEqual([]);
  });

  it("starts nothing without a model key, and reports it", async () => {
    env.OPENROUTER_API_KEY = undefined;
    await track("job_change");

    await expect(planEvents()).resolves.toEqual(["acknowledged"]);

    await expect(liveSearches()).resolves.toEqual([]);
    expect(reportMessage).toHaveBeenCalledWith(expect.any(String), "warning", {
      extra: { missing: ["OPENROUTER_API_KEY"] },
    });
  });

  it("leaves out news phrases that cannot be searched", async () => {
    answerPlan({ ...PLAN, funding_news: ["--", "retail startup raises funding"] });
    await track("funding");

    await planEvents();

    await expect(liveSearches()).resolves.toMatchObject([
      { spec: { phrase: "retail startup raises funding" } },
    ]);
  });

  it.each([
    ["job title", "job_change", { titles: ["--"] }],
    ["job to look for", "job_opening", { opening: "--" }],
  ] as const)("tries again when the plan names no %s", async (_missing, event, answer) => {
    answerPlan({ ...PLAN, ...answer });
    await track(event);

    await expect(planEvents()).resolves.toEqual([{ retryAfterSeconds: 30 }]);
    await expect(liveSearches()).resolves.toEqual([]);

    answerPlan();
    await expect(planEvents()).resolves.toEqual(["acknowledged"]);
    await expect(liveSearches()).resolves.toHaveLength(1);
  });
});
