import type { SignalQuerySpec } from "@huglead/storage-values";
import { SignalQuerySpecSchema } from "@huglead/storage-values";
import type { SignalQuery as SignalQueryRow } from "@prisma/client";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  SignalQueryRepository,
  type SignalQueryCreate,
} from "../../src/repositories/signal-query.repository.js";
import {
  seedOrganization,
  seedProduct,
  seedQuery,
  seedSubscription,
} from "../helpers/d1-fixtures.js";
import { useScratchPrisma } from "../helpers/scratch-d1.js";

const d1 = useScratchPrisma();
const PROPERTY_TIMEOUT_MS = 60_000;

const DUE_AT = new Date("2026-06-01T00:00:00.000Z");
const NOW = new Date("2026-06-01T12:00:00.000Z");
const LATER = new Date("2026-06-01T15:00:00.000Z");

const spec: fc.Arbitrary<SignalQuerySpec> = fc.oneof(
  fc.record({
    type: fc.constant("phrase" as const),
    phrase: fc
      .string({ unit: "binary", minLength: 1, maxLength: 60 })
      .map((phrase) => ` ${phrase}\n`)
      .filter((phrase) => SignalQuerySpecSchema.safeParse({ type: "phrase", phrase }).success),
  }),
  fc.record({
    type: fc.constant("competitor" as const),
    domain: fc.domain(),
    linkedinUrl: fc.webUrl(),
  }),
  fc.record({
    type: fc.constant("followers" as const),
    domain: fc.domain(),
    xHandle: fc.stringMatching(/^\w+$/),
  }),
);

function queries(): SignalQueryRepository {
  return new SignalQueryRepository(d1.client);
}

function queryInput(data: Partial<SignalQueryCreate> = {}): SignalQueryCreate {
  return {
    fingerprint: "reddit:asking:crm",
    intervalMinutes: 180,
    kind: "asking",
    nextRunAt: DUE_AT,
    source: "reddit",
    spec: { type: "phrase", phrase: "crm" },
    ...data,
  };
}

async function stored(id: string): Promise<SignalQueryRow> {
  return d1.client.signalQuery.findUniqueOrThrow({ where: { id } });
}

function idsOf(rows: readonly { id: string }[]): string[] {
  return rows.map(({ id }) => id);
}

describe("SignalQueryRepository.createIfAbsent on D1", () => {
  it("creates one query per fingerprint and reports only the first call as created", async () => {
    const first = await queries().createIfAbsent(queryInput());
    const second = await queries().createIfAbsent(queryInput({ intervalMinutes: 60 }));

    expect(first).toMatchObject({
      created: true,
      query: { ...queryInput(), status: "active", runCount: 0 },
    });
    expect(second).toEqual({ created: false, query: first.query });
    await expect(queries().findById(first.query.id)).resolves.toEqual(first.query);
    await expect(queries().findById("q_none")).resolves.toBeNull();
  });

  it(
    "stores and reads back every spec as written, with a trimmed phrase",
    async () => {
      let run = 0;

      await fc.assert(
        fc.asyncProperty(spec, async (written) => {
          run += 1;
          const { query } = await queries().createIfAbsent(
            queryInput({ fingerprint: `reddit:asking:${String(run)}`, spec: written }),
          );

          const trimmed =
            written.type === "phrase" ? { ...written, phrase: written.phrase.trim() } : written;
          expect(query.spec).toEqual(trimmed);
          await expect(stored(query.id)).resolves.toMatchObject({ spec: trimmed });
        }),
        { numRuns: 40 },
      );
    },
    PROPERTY_TIMEOUT_MS,
  );

  it("refuses a spec it could not read back, before anything is stored", async () => {
    const tooLong = queryInput({ spec: { type: "phrase", phrase: "a".repeat(201) } });

    await expect(queries().createIfAbsent(tooLong)).rejects.toThrow("signal_query.spec");
    await expect(
      queries().listDue({ now: NOW, sources: [tooLong.source], limit: 10 }),
    ).resolves.toEqual([]);
  });

  it("names the spec column when it holds something else", async () => {
    await seedQuery(d1.client, "q_1", { spec: { type: "phrase" } });

    await expect(queries().findById("q_1")).rejects.toThrow("signal_query.spec");
  });
});

describe("SignalQueryRepository scheduling on D1", () => {
  it("lets exactly one of two claims from the same nextRunAt win, and gives a claim back", async () => {
    const { query } = await queries().createIfAbsent(queryInput());

    const claims = await Promise.all([
      queries().moveNextRun(query.id, query.nextRunAt, LATER),
      queries().moveNextRun(query.id, query.nextRunAt, LATER),
    ]);

    expect(claims.toSorted()).toEqual([false, true]);
    await expect(stored(query.id)).resolves.toMatchObject({ nextRunAt: LATER });
    await expect(queries().moveNextRun(query.id, LATER, DUE_AT)).resolves.toBe(true);
    await expect(stored(query.id)).resolves.toMatchObject({ nextRunAt: DUE_AT });
  });

  it("never moves the next run of a stopped query", async () => {
    await seedQuery(d1.client, "q_1", { status: "stopped", nextRunAt: DUE_AT });

    await expect(queries().moveNextRun("q_1", DUE_AT, LATER)).resolves.toBe(false);
  });

  it("lists due queries of the given sources, oldest first, without those a provider runs", async () => {
    await seedQuery(d1.client, "q_now", { nextRunAt: NOW });
    await seedQuery(d1.client, "q_oldest", { nextRunAt: DUE_AT, source: "web" });
    await seedQuery(d1.client, "q_later", { nextRunAt: LATER });
    await seedQuery(d1.client, "q_stopped", { nextRunAt: DUE_AT, status: "stopped" });
    await seedQuery(d1.client, "q_monitor", { nextRunAt: DUE_AT, externalMonitorId: "m_1" });
    await seedQuery(d1.client, "q_x", { nextRunAt: DUE_AT, source: "x" });

    const due = await queries().listDue({ now: NOW, sources: ["reddit", "web"], limit: 10 });
    const first = await queries().listDue({ now: NOW, sources: ["reddit", "web"], limit: 1 });

    expect(idsOf(due)).toEqual(["q_oldest", "q_now"]);
    expect(idsOf(first)).toEqual(["q_oldest"]);
  });

  it("runs no query when no source is given", async () => {
    d1.resetStatements();

    await expect(queries().listDue({ now: NOW, sources: [], limit: 10 })).resolves.toEqual([]);
    expect(d1.statements).toEqual([]);
  });
});

describe("SignalQueryRepository.syncStatuses on D1", () => {
  it("stops queries without a live subscriber and makes them due again once they have one", async () => {
    for (const name of ["live", "dropped"]) {
      const organizationId = `t_${name}`;
      const link = { organizationId, productId: `p_${name}`, queryId: `q_${name}` };
      await seedOrganization(d1.client, organizationId);
      await seedSubscription(d1.client, organizationId);
      await seedProduct(d1.client, link.productId, link.organizationId);
      await seedQuery(d1.client, link.queryId, { nextRunAt: LATER });
      await d1.client.productQuery.create({ data: link });
    }

    await expect(queries().syncStatuses({ now: NOW, previewEndsAfter: NOW })).resolves.toEqual({
      activated: 0,
      stopped: 0,
    });

    const dropped = { productId_queryId: { productId: "p_dropped", queryId: "q_dropped" } };
    await d1.client.productQuery.update({ where: dropped, data: { droppedAt: NOW } });
    d1.resetStatements();

    await expect(queries().syncStatuses({ now: NOW, previewEndsAfter: NOW })).resolves.toEqual({
      activated: 0,
      stopped: 1,
    });
    expect(d1.statements).toHaveLength(2);
    await expect(stored("q_live")).resolves.toMatchObject({ status: "active", nextRunAt: LATER });
    await expect(stored("q_dropped")).resolves.toMatchObject({ status: "stopped" });

    await d1.client.productQuery.update({ where: dropped, data: { droppedAt: null } });

    await expect(queries().syncStatuses({ now: NOW, previewEndsAfter: NOW })).resolves.toEqual({
      activated: 1,
      stopped: 0,
    });
    await expect(stored("q_dropped")).resolves.toMatchObject({ status: "active", nextRunAt: NOW });
  });

  it("makes an active query that never ran due again, and no other", async () => {
    await seedQuery(d1.client, "q_new", { nextRunAt: LATER });
    await seedQuery(d1.client, "q_ran", { nextRunAt: LATER, runCount: 1 });
    await seedQuery(d1.client, "q_stopped", { nextRunAt: LATER, status: "stopped" });

    for (const id of ["q_new", "q_ran", "q_stopped"]) {
      await queries().makeDueIfNeverRun(id, NOW);
    }

    await expect(stored("q_new")).resolves.toMatchObject({ nextRunAt: NOW });
    await expect(stored("q_ran")).resolves.toMatchObject({ nextRunAt: LATER });
    await expect(stored("q_stopped")).resolves.toMatchObject({ nextRunAt: LATER });
  });

  it("activates a stopped query once and leaves an active one alone", async () => {
    await seedQuery(d1.client, "q_1", { status: "stopped", nextRunAt: DUE_AT });

    await expect(queries().activateIfStopped("q_1", NOW)).resolves.toBe(true);
    await expect(queries().activateIfStopped("q_1", LATER)).resolves.toBe(false);
    await expect(stored("q_1")).resolves.toMatchObject({ status: "active", nextRunAt: NOW });
  });
});

describe("SignalQueryRepository.listActiveByTerms on D1", () => {
  it("lists the source's active phrase searches holding any term, most leads first", async () => {
    const longDomain = `${"long-".repeat(12)}name.example`;
    await seedQuery(d1.client, "q_few", { fingerprint: "reddit:asking:crm small", leadCount: 1 });
    await seedQuery(d1.client, "q_many", { fingerprint: "reddit:asking:c++ help", leadCount: 9 });
    await seedQuery(d1.client, "q_long", {
      fingerprint: `reddit:engaging:${longDomain}`,
      leadCount: 5,
    });
    await seedQuery(d1.client, "q_none", { fingerprint: "reddit:asking:c# help", leadCount: 20 });
    await seedQuery(d1.client, "q_x", { fingerprint: "x:asking:crm", source: "x", leadCount: 20 });
    await seedQuery(d1.client, "q_stopped", {
      fingerprint: "reddit:asking:crm",
      status: "stopped",
      leadCount: 20,
    });
    await seedQuery(d1.client, "q_own", {
      fingerprint: "reddit:asking:own_posts crm",
      leadCount: 20,
      spec: { type: "own_posts", productId: "crm", linkedinUrl: "https://linkedin.com/in/crm" },
    });
    const unknown = Array.from({ length: 150 }, (_, index) => `absent${String(index)}`);
    const terms = [...unknown, "crm", "c++", "%", longDomain];

    const all = await queries().listActiveByTerms({ source: "reddit", terms, limit: 10 });
    const best = await queries().listActiveByTerms({ source: "reddit", terms, limit: 2 });

    expect(idsOf(all)).toEqual(["q_many", "q_long", "q_few"]);
    expect(idsOf(best)).toEqual(["q_many", "q_long"]);
    await expect(
      queries().listActiveByTerms({ source: "reddit", terms: [], limit: 10 }),
    ).resolves.toEqual([]);
  });
});

describe("SignalQueryRepository monitors on D1", () => {
  it("sets a monitor id only while there is none and clears only the id it was given", async () => {
    await seedQuery(d1.client, "q_1");

    await expect(queries().setExternalMonitorId("q_1", "m_1")).resolves.toBe(true);
    await expect(queries().setExternalMonitorId("q_1", "m_2")).resolves.toBe(false);
    await expect(queries().clearExternalMonitorId("q_1", "m_2")).resolves.toBe(false);
    await expect(stored("q_1")).resolves.toMatchObject({ externalMonitorId: "m_1" });
    await expect(queries().clearExternalMonitorId("q_1", "m_1")).resolves.toBe(true);
    await expect(stored("q_1")).resolves.toMatchObject({ externalMonitorId: null });
  });

  it("lists the active queries of one source, with or without a monitor", async () => {
    await seedQuery(d1.client, "q_monitor", { source: "web", externalMonitorId: "m_1" });
    await seedQuery(d1.client, "q_plain", { source: "web" });
    await seedQuery(d1.client, "q_stopped", { source: "web", status: "stopped" });
    await seedQuery(d1.client, "q_reddit");

    expect(idsOf(await queries().listActiveBySource("web")).toSorted()).toEqual([
      "q_monitor",
      "q_plain",
    ]);
  });

  it("lists stopped queries that still have a monitor, up to the limit", async () => {
    const at = (day: number) => new Date(Date.UTC(2026, 4, day));
    const monitored = { status: "stopped", externalMonitorId: "m" } as const;
    await seedQuery(d1.client, "q_b", { ...monitored, updatedAt: at(2) });
    await seedQuery(d1.client, "q_a", { ...monitored, updatedAt: at(1) });
    await seedQuery(d1.client, "q_c", { ...monitored, updatedAt: at(3) });
    await seedQuery(d1.client, "q_clean", { status: "stopped", updatedAt: at(1) });
    await seedQuery(d1.client, "q_active", { externalMonitorId: "m", updatedAt: at(1) });

    expect(idsOf(await queries().listStoppedWithMonitor(2))).toEqual(["q_a", "q_b"]);
  });

  it("lists the stopped queries of the given sources only, so others cannot fill the limit", async () => {
    const monitored = { status: "stopped", externalMonitorId: "m" } as const;
    await seedQuery(d1.client, "q_x", { ...monitored, source: "x" });
    await seedQuery(d1.client, "q_linkedin", { ...monitored, source: "linkedin" });

    expect(idsOf(await queries().listStoppedWithMonitor(1, ["linkedin"]))).toEqual(["q_linkedin"]);
    await expect(queries().listStoppedWithMonitor(1, [])).resolves.toEqual([]);
  });
});

describe("SignalQueryRepository.postponeMonitorStops on D1", () => {
  it("moves stopped queries behind the others and leaves an active one alone", async () => {
    const monitored = { externalMonitorId: "m", updatedAt: DUE_AT };
    await seedQuery(d1.client, "q_first", { ...monitored, status: "stopped" });
    await seedQuery(d1.client, "q_second", { ...monitored, status: "stopped", updatedAt: NOW });
    await seedQuery(d1.client, "q_active", monitored);

    await queries().postponeMonitorStops(["q_first", "q_active"]);

    expect(idsOf(await queries().listStoppedWithMonitor(2))).toEqual(["q_second", "q_first"]);
    await expect(stored("q_active")).resolves.toMatchObject({ updatedAt: DUE_AT });
  });
});

describe("SignalQueryRepository pace on D1", () => {
  it("gives runs that finish together one count each, so each decides from its own", async () => {
    await seedQuery(d1.client, "q_1", { runCount: 3, runsSinceLead: 1 });
    const run = { cursor: null, newSignals: 0, startedAt: NOW };
    d1.resetStatements();

    const completed = await Promise.all(
      Array.from({ length: 6 }, () => queries().completeRun("q_1", run)),
    );

    expect(
      completed
        .map(({ runCount, runsSinceLead }) => ({ runCount, runsSinceLead }))
        .toSorted((left, right) => left.runCount - right.runCount),
    ).toEqual(
      Array.from({ length: 6 }, (_, index) => ({
        runCount: 4 + index,
        runsSinceLead: 2 + index,
      })),
    );
    expect(d1.statements).toHaveLength(6);
  });

  it("moves an interval only from the value it was decided on, and leaves the next run", async () => {
    await seedQuery(d1.client, "q_1", { intervalMinutes: 360, nextRunAt: DUE_AT });

    const moves = await Promise.all([
      queries().moveInterval("q_1", 360, 180),
      queries().moveInterval("q_1", 360, 180),
    ]);

    expect(moves.toSorted()).toEqual([false, true]);
    await expect(stored("q_1")).resolves.toMatchObject({
      intervalMinutes: 180,
      nextRunAt: DUE_AT,
    });
  });
});

describe("SignalQueryRepository counters on D1", () => {
  it("counts a partial run without calling it the last one", async () => {
    await seedQuery(d1.client, "q_1", { cursor: "c_0", failureCount: 1 });
    const partial = { cursor: null, isPartial: true, newSignals: 3, startedAt: NOW };

    await queries().completeRun("q_1", partial);
    await expect(stored("q_1")).resolves.toMatchObject({
      cursor: null,
      failureCount: 0,
      lastRunAt: null,
      runCount: 1,
      signalCount: 3,
    });

    await queries().completeRun("q_1", { cursor: null, newSignals: 0, startedAt: DUE_AT });
    await queries().completeRun("q_1", partial);
    await expect(stored("q_1")).resolves.toMatchObject({ lastRunAt: DUE_AT, runCount: 3 });
  });

  it("counts failures in a row, finished runs and leads", async () => {
    await seedQuery(d1.client, "q_1", { cursor: "c_0" });

    await queries().recordFailure("q_1");
    await queries().recordFailure("q_1");
    await expect(stored("q_1")).resolves.toMatchObject({
      cursor: "c_0",
      failureCount: 2,
      lastRunAt: null,
      runCount: 0,
    });

    await queries().completeRun("q_1", { cursor: "c_1", newSignals: 3, startedAt: DUE_AT });
    await queries().completeRun("q_1", { cursor: null, newSignals: 4, startedAt: NOW });
    await expect(stored("q_1")).resolves.toMatchObject({
      cursor: null,
      failureCount: 0,
      lastRunAt: NOW,
      runCount: 2,
      runsSinceLead: 2,
      signalCount: 7,
    });

    await queries().recordLead("q_1", LATER);
    await expect(stored("q_1")).resolves.toMatchObject({
      lastLeadAt: LATER,
      leadCount: 1,
      runCount: 2,
      runsSinceLead: 0,
    });
  });
});
