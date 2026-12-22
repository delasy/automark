import fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ClaimsDO } from "../../../src/durable-objects/claims.do.js";
import {
  fakeDurableObjectState,
  type FakeDurableObjectState,
} from "../../helpers/durable-object-state.js";

const NOW = new Date("2026-08-27T12:00:00.000Z").getTime();

let state: FakeDurableObjectState;
let object: ClaimsDO;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  state = fakeDurableObjectState();
  object = new ClaimsDO(state.ctx, {});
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

type ClaimsOp =
  | { kind: "claim"; ttlMs: number; value: string | undefined }
  | { kind: "read" }
  | { kind: "release"; value: string | undefined }
  | { kind: "advance"; ms: number }
  | { kind: "toDeadline"; offsetMs: number }
  | { kind: "alarm" };

type CallOp = Extract<ClaimsOp, { kind: "claim" | "read" | "release" }>;

interface HeldClaim {
  expiresAt: number;
  value: string;
}

class ClaimsModel {
  public claim: HeldClaim | undefined;

  public liveDeadline(now: number): number | undefined {
    return this.claim !== undefined && this.claim.expiresAt > now
      ? this.claim.expiresAt
      : undefined;
  }

  public reply(op: CallOp, now: number): unknown {
    const held = this.liveDeadline(now) === undefined ? undefined : this.claim;

    switch (op.kind) {
      case "claim":
        if (held !== undefined) {
          return { claimed: false };
        }

        this.claim = { expiresAt: now + op.ttlMs, value: op.value ?? "1" };
        return { claimed: true };
      case "read":
        return { value: held?.value ?? null };
      case "release":
        if (op.value === undefined || this.claim?.value === op.value) {
          this.claim = undefined;
        }

        return {};
    }
  }
}

const ValueArb = fc.option(fc.constantFrom("token-1", "token-2"), { nil: undefined });

const ClockOpArb: fc.Arbitrary<ClaimsOp> = fc.oneof(
  fc.record({
    kind: fc.constant("advance" as const),
    ms: fc.oneof(fc.constant(0), fc.integer({ min: 0, max: 60_000 })),
  }),
  fc.record({
    kind: fc.constant("toDeadline" as const),
    offsetMs: fc.integer({ min: -1, max: 1 }),
  }),
  fc.record({ kind: fc.constant("alarm" as const) }),
);

const CallOpArb: fc.Arbitrary<ClaimsOp> = fc.oneof(
  fc.record({
    kind: fc.constant("claim" as const),
    ttlMs: fc.integer({ min: 1, max: 60_000 }),
    value: ValueArb,
  }),
  fc.record({ kind: fc.constant("read" as const) }),
  fc.record({ kind: fc.constant("release" as const), value: ValueArb }),
);

const OpsArb: fc.Arbitrary<ClaimsOp[]> = fc
  .array(fc.tuple(ClockOpArb, CallOpArb), { maxLength: 25 })
  .map((steps) => steps.flat());

interface Replayed {
  model: ClaimsModel;
  now: number;
}

async function runAlarmAt(now: number, model: ClaimsModel): Promise<void> {
  vi.setSystemTime(now);
  await fireAlarm();

  const live = model.liveDeadline(now);

  if (live === undefined) {
    expect(state.alarmAt).toBeNull();
  } else {
    expect(state.alarmAt).toBe(live);
  }
}

async function replay(ops: ClaimsOp[]): Promise<Replayed> {
  state = fakeDurableObjectState();
  object = new ClaimsDO(state.ctx, {});
  const model = new ClaimsModel();
  let now = NOW;
  vi.setSystemTime(now);

  for (const op of ops) {
    if (op.kind === "advance") {
      now += op.ms;
      vi.setSystemTime(now);
    } else if (op.kind === "toDeadline") {
      now = Math.max(now, (model.claim?.expiresAt ?? now) + op.offsetMs);
      vi.setSystemTime(now);
    } else if (op.kind === "alarm") {
      now = Math.max(now, state.alarmAt ?? now);
      await runAlarmAt(now, model);
    } else {
      const { kind, ...payload } = op;

      expect(await json(kind, payload)).toEqual(model.reply(op, now));
    }

    const live = model.liveDeadline(now);

    if (live !== undefined) {
      expect(state.alarmAt).toBeGreaterThanOrEqual(live);
    }
  }

  return { model, now };
}

describe("ClaimsDO against a model of one expiring claim", () => {
  it("answers claim, read and release as one expiring lock, with the alarm armed at its live deadline", async () => {
    await fc.assert(fc.asyncProperty(OpsArb, async (ops) => void (await replay(ops))));
  });

  it("clears its storage and alarm once the alarm fires after the last call", async () => {
    await fc.assert(
      fc.asyncProperty(OpsArb, async (ops) => {
        const replayed = await replay(ops);

        if (state.alarmAt !== null) {
          await runAlarmAt(Math.max(replayed.now, state.alarmAt), replayed.model);
        }

        expect(state.alarmAt).toBeNull();
        expect(state.storage.size).toBe(0);
        expect(await json("claim", { ttlMs: 1 })).toEqual({ claimed: true });
      }),
    );
  });
});

describe("ClaimsDO claim", () => {
  it("arms the expiry alarm at the claim's own deadline", async () => {
    await json("claim", { ttlMs: 60_000 });

    expect(state.alarmAt).toBe(NOW + 60_000);
  });

  it("re-arms an alarm that fires early at the still-live claim, then clears everything", async () => {
    await json("claim", { ttlMs: 60_000, value: "token-1" });

    vi.setSystemTime(NOW + 10_000);
    await fireAlarm();

    expect(state.alarmAt).toBe(NOW + 60_000);
    expect(await json("read")).toEqual({ value: "token-1" });

    vi.setSystemTime(NOW + 60_000);
    await fireAlarm();

    expect(state.alarmAt).toBeNull();
    expect(state.storage.size).toBe(0);
  });
});

describe("ClaimsDO release", () => {
  it("keeps a claim another holder's value does not match", async () => {
    await json("claim", { ttlMs: 60_000, value: "token-1" });

    await json("release", { value: "token-2" });

    expect(await json("read")).toEqual({ value: "token-1" });
  });
});

describe("ClaimsDO unknown action", () => {
  it("answers 404 rather than a silent granted claim", async () => {
    const res = await call("nonsense");

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ action: "nonsense", error: "unknown_action" });
  });
});
