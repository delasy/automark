import { DurableObjectCallError } from "@huglead/shared/utils";
import fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import { RateLimiterDO } from "../../../src/durable-objects/rate-limiter.do.js";
import {
  fakeDurableObjectState,
  type FakeDurableObjectState,
} from "../../helpers/durable-object-state.js";

const NOW = new Date("2026-08-27T12:00:00.000Z").getTime();

let state: FakeDurableObjectState;
let object: RateLimiterDO;

function fresh(): void {
  vi.setSystemTime(NOW);
  state = fakeDurableObjectState();
  object = new RateLimiterDO(state.ctx, {});
}

beforeEach(() => {
  vi.useFakeTimers();
  fresh();
});

afterEach(() => {
  vi.useRealTimers();
});

function call(action: string, payload: unknown = {}): Promise<Response> {
  return object.fetch(
    new Request(`https://durable-object.invalid/${action}`, {
      body: JSON.stringify(payload),
      method: "POST",
    }),
  );
}

async function json(action: string, payload: unknown = {}): Promise<unknown> {
  return (await call(action, payload)).json();
}

async function fireAlarm(): Promise<void> {
  state.alarmAt = null;
  await object.alarm();
}

const BUCKET = { capacity: 3, refillPerMs: 3 / 60_000, ttlMs: 60_000 };

const ORGANIZATIONS = "u1\u001fGET /api/organizations";
const MEMBERS = "u1\u001fPOST /api/organizations/:organizationId/members";

function increment(key: string, windowMs = 15_000): Promise<unknown> {
  return json("window-increment", { key, windowMs });
}

function release(key: string, resetAt: number): Promise<unknown> {
  return json("window-release", { key, resetAt });
}

function storedWindow(key: string): unknown {
  return state.storage.get(`window:${key}`);
}

interface BucketRequest {
  capacity: number;
  refillPerMs: number;
  ttlMs: number;
}

interface BucketCase {
  capacity: number;
  periodMs: number;
  request: BucketRequest;
}

interface Arrival {
  at: number;
  allowed: boolean;
}

interface WindowModel {
  resetAt: number;
  totalHits: number;
}

type WindowOp =
  | { kind: "increment"; key: string; windowMs: number }
  | { kind: "advance"; ms: number }
  | { kind: "alarm" };

type DeadlineOp =
  | { kind: "bucket"; ttlMs: number }
  | { kind: "increment"; key: string; windowMs: number }
  | { kind: "advance"; ms: number };

type Wake = { kind: "wait"; ms: number } | { kind: "deadline"; pick: number; offsetMs: number };

const TokenBucketReplySchema = z.object({ allowed: z.boolean() });
const WindowSchema = z.object({ resetAt: z.number(), totalHits: z.number() });
const BucketStateSchema = z.object({ expiresAt: z.number() });

const WINDOW_KEYS = [ORGANIZATIONS, MEMBERS, "u2\u001fGET /api/organizations"];

const BucketCaseArb: fc.Arbitrary<BucketCase> = fc
  .record({
    capacity: fc.integer({ min: 1, max: 6 }),
    periodMs: fc.integer({ min: 50, max: 20_000 }),
    slackMs: fc.integer({ min: 0, max: 60_000 }),
  })
  .map(({ capacity, periodMs, slackMs }) => ({
    capacity,
    periodMs,
    request: { capacity, refillPerMs: 1 / periodMs, ttlMs: capacity * periodMs + slackMs },
  }));

const GapsArb = fc.array(fc.integer({ min: 0, max: 40_000 }), { minLength: 1, maxLength: 30 });

const WindowKeyArb = fc.constantFrom(...WINDOW_KEYS);

const WindowMsArb = fc.integer({ min: 1, max: 90_000 });

const AdvanceArb = fc.record({
  kind: fc.constant("advance" as const),
  ms: fc.integer({ min: 0, max: 60_000 }),
});

const IncrementArb = fc.record({
  kind: fc.constant("increment" as const),
  key: WindowKeyArb,
  windowMs: WindowMsArb,
});

const WindowOpArb: fc.Arbitrary<WindowOp> = fc.oneof(
  IncrementArb,
  AdvanceArb,
  fc.record({ kind: fc.constant("alarm" as const) }),
);

const DeadlineOpArb: fc.Arbitrary<DeadlineOp> = fc.oneof(
  fc.record({ kind: fc.constant("bucket" as const), ttlMs: WindowMsArb }),
  IncrementArb,
  AdvanceArb,
);

const WakeArb: fc.Arbitrary<Wake> = fc.oneof(
  fc.record({ kind: fc.constant("wait" as const), ms: fc.integer({ min: 0, max: 120_000 }) }),
  fc.record({
    kind: fc.constant("deadline" as const),
    pick: fc.nat(),
    offsetMs: fc.integer({ min: -1, max: 1 }),
  }),
);

async function arrivals(request: BucketRequest, gaps: number[]): Promise<Arrival[]> {
  fresh();
  let at = NOW;
  const out: Arrival[] = [];

  for (const gap of gaps) {
    at += gap;
    vi.setSystemTime(at);
    const { allowed } = TokenBucketReplySchema.parse(await json("token-bucket", request));
    out.push({ at, allowed });
  }

  return out;
}

function storedDeadlines(): Map<string, number> {
  return new Map(
    [...state.storage].map(([key, value]) => [
      key,
      key === "bucket"
        ? BucketStateSchema.parse(value).expiresAt
        : WindowSchema.parse(value).resetAt,
    ]),
  );
}

function applyToModel(model: Map<string, WindowModel>, op: WindowOp, now: number): void {
  const current = op.kind === "advance" || op.kind === "alarm" ? undefined : model.get(op.key);

  if (op.kind === "increment") {
    model.set(
      op.key,
      current !== undefined && current.resetAt > now
        ? { resetAt: current.resetAt, totalHits: current.totalHits + 1 }
        : { resetAt: now + op.windowMs, totalHits: 1 },
    );
  } else if (op.kind === "alarm") {
    for (const [key, window] of model) {
      if (window.resetAt <= now) {
        model.delete(key);
      }
    }
  }
}

describe("RateLimiterDO token bucket", () => {
  it("never admits more than the capacity plus what refilled across any stretch of calls", async () => {
    await fc.assert(
      fc.asyncProperty(BucketCaseArb, GapsArb, async ({ capacity, periodMs, request }, gaps) => {
        const seen = await arrivals(request, gaps);

        seen.forEach((first, start) => {
          let allowed = 0;

          for (const last of seen.slice(start)) {
            allowed += last.allowed ? 1 : 0;

            expect(allowed).toBeLessThanOrEqual(capacity + (last.at - first.at) / periodMs + 1e-9);
          }
        });
      }),
    );
  });

  it("always admits a call that comes more than one refill period after the previous one", async () => {
    await fc.assert(
      fc.asyncProperty(BucketCaseArb, GapsArb, async ({ periodMs, request }, gaps) => {
        const seen = await arrivals(request, gaps);

        seen.forEach((arrival, index) => {
          const previous = seen[index - 1];

          if (previous === undefined || arrival.at - previous.at > periodMs) {
            expect(arrival.allowed).toBe(true);
          }
        });
      }),
    );
  });

  it("admits a burst of exactly the capacity from a fresh bucket or one idle past its ttl", async () => {
    await fc.assert(
      fc.asyncProperty(
        BucketCaseArb,
        fc.array(fc.integer({ min: 0, max: 40_000 }), { maxLength: 10 }),
        async ({ capacity, request }, history) => {
          const before = await arrivals(request, history);
          const last = before.at(-1);
          vi.setSystemTime(last === undefined ? NOW : last.at + request.ttlMs + 1);
          const burst: boolean[] = [];

          for (let call = 0; call <= capacity; call += 1) {
            burst.push(TokenBucketReplySchema.parse(await json("token-bucket", request)).allowed);
          }

          expect(burst).toEqual([...Array.from({ length: capacity }, () => true), false]);
        },
      ),
    );
  });

  it("arms the alarm at the bucket's ttl", async () => {
    await json("token-bucket", BUCKET);

    expect(state.alarmAt).toBe(NOW + 60_000);
  });
});

describe("RateLimiterDO windows", () => {
  it("counts each key's hits in fixed windows and keeps an alarm armed by every window's reset", async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(WindowOpArb, { maxLength: 40 }), async (ops) => {
        fresh();
        let now = NOW;
        const model = new Map<string, WindowModel>();

        for (const op of ops) {
          if (op.kind === "advance") {
            now += op.ms;
            vi.setSystemTime(now);
          } else if (op.kind === "alarm") {
            if (state.alarmAt === null) {
              continue;
            }

            now = Math.max(now, state.alarmAt);
            vi.setSystemTime(now);
            await fireAlarm();
          } else {
            const reply = WindowSchema.parse(await increment(op.key, op.windowMs));
            applyToModel(model, op, now);

            expect(reply).toEqual(model.get(op.key));
            continue;
          }

          applyToModel(model, op, now);

          for (const key of WINDOW_KEYS) {
            expect(storedWindow(key)).toEqual(model.get(key));
          }

          for (const window of model.values()) {
            expect(state.alarmAt ?? Infinity).toBeLessThanOrEqual(window.resetAt);
          }
        }
      }),
    );
  });

  it("keeps a window open through the millisecond before its reset and opens a fresh one at it", async () => {
    await fc.assert(
      fc.asyncProperty(
        WindowMsArb,
        fc.integer({ min: 1, max: 5 }),
        WindowMsArb,
        fc.constantFrom(-1, 0),
        async (windowMs, hits, nextWindowMs, offsetMs) => {
          fresh();

          for (let hit = 0; hit < hits; hit += 1) {
            await increment(ORGANIZATIONS, windowMs);
          }

          vi.setSystemTime(NOW + windowMs + offsetMs);

          expect(await increment(ORGANIZATIONS, nextWindowMs)).toEqual(
            offsetMs < 0
              ? { resetAt: NOW + windowMs, totalHits: hits + 1 }
              : { resetAt: NOW + windowMs + nextWindowMs, totalHits: 1 },
          );
        },
      ),
    );
  });
});

describe("RateLimiterDO alarm run", () => {
  it("keeps exactly the live bucket and windows and re-arms at the earliest of them", async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(DeadlineOpArb, { maxLength: 25 }), WakeArb, async (ops, wake) => {
        fresh();
        let now = NOW;

        for (const op of ops) {
          if (op.kind === "advance") {
            now += op.ms;
            vi.setSystemTime(now);
          } else if (op.kind === "bucket") {
            await json("token-bucket", { ...BUCKET, ttlMs: op.ttlMs });
          } else {
            await increment(op.key, op.windowMs);
          }
        }

        const deadlines = [...storedDeadlines().values()];
        const target = deadlines[wake.kind === "deadline" ? wake.pick % deadlines.length : -1];
        now =
          wake.kind === "wait" || target === undefined
            ? now + (wake.kind === "wait" ? wake.ms : 0)
            : Math.max(now, target + wake.offsetMs);
        vi.setSystemTime(now);
        const live = new Map([...storedDeadlines()].filter(([, deadline]) => deadline > now));

        await fireAlarm();

        expect(storedDeadlines()).toEqual(live);
        expect(state.alarmAt).toBe(live.size === 0 ? null : Math.min(...live.values()));
      }),
    );
  });
});

describe("RateLimiterDO reset", () => {
  it("clears the bucket and every window", async () => {
    await json("token-bucket", BUCKET);
    await increment(ORGANIZATIONS);
    await increment(MEMBERS);

    await expect(json("reset")).resolves.toEqual({});

    expect(state.storage.size).toBe(0);
  });
});

describe("RateLimiterDO window payloads", () => {
  it("rejects a window-increment without a key", async () => {
    await expect(call("window-increment", { windowMs: 15_000 })).rejects.toBeInstanceOf(
      DurableObjectCallError,
    );
  });

  it("rejects an empty key", async () => {
    await expect(call("window-increment", { key: "", windowMs: 15_000 })).rejects.toBeInstanceOf(
      DurableObjectCallError,
    );
  });
});

describe("RateLimiterDO window-release", () => {
  const WINDOW_MS = 15_000;
  const resetAt = NOW + WINDOW_MS;

  it("takes one hit back from the window it was counted in, and from no other key", async () => {
    await increment(MEMBERS, WINDOW_MS);
    await increment(MEMBERS, WINDOW_MS);
    await increment(ORGANIZATIONS, WINDOW_MS);

    await expect(release(MEMBERS, resetAt)).resolves.toEqual({});

    expect(storedWindow(MEMBERS)).toEqual({ resetAt, totalHits: 1 });
    expect(storedWindow(ORGANIZATIONS)).toEqual({ resetAt, totalHits: 1 });
    await expect(increment(MEMBERS, WINDOW_MS)).resolves.toEqual({ resetAt, totalHits: 2 });
  });

  it("never makes room for more hits than were counted", async () => {
    await increment(MEMBERS, WINDOW_MS);

    await release(MEMBERS, resetAt);
    await release(MEMBERS, resetAt);

    await expect(increment(MEMBERS, WINDOW_MS)).resolves.toEqual({ resetAt, totalHits: 1 });
  });

  it("leaves a window alone that started after the hit was counted, or never did", async () => {
    await increment(MEMBERS, WINDOW_MS);
    vi.setSystemTime(resetAt + 1);
    const next = await increment(MEMBERS, WINDOW_MS);

    await release(MEMBERS, resetAt);
    await release(ORGANIZATIONS, resetAt);

    expect(storedWindow(MEMBERS)).toEqual(next);
    expect(storedWindow(ORGANIZATIONS)).toBeUndefined();
  });
});

describe("RateLimiterDO alarm", () => {
  it("deletes a large expired set in chunks the storage API accepts", async () => {
    for (let i = 0; i < 130; i += 1) {
      await increment(`u1\u001fGET /api/route-${String(i)}`, 15_000);
    }
    await increment(MEMBERS, 90_000);
    vi.setSystemTime(NOW + 15_001);

    await fireAlarm();

    const deleted = vi.mocked(state.ctx.storage.delete).mock.calls.map(([keys]) => keys);

    expect(deleted.every((keys) => keys.length <= 128)).toBe(true);
    expect(deleted.flat()).toHaveLength(130);
    expect([...state.storage.keys()]).toEqual([`window:${MEMBERS}`]);
    expect(state.alarmAt).toBe(NOW + 90_000);
  });
});

describe("RateLimiterDO unknown action", () => {
  it("answers 404 rather than a silent no-op limiter", async () => {
    const res = await call("nonsense");

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ action: "nonsense", error: "unknown_action" });
  });
});
