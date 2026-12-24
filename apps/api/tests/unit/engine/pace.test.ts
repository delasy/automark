import { SignalSource } from "@huglead/db";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { nextInterval, type PaceState } from "../../../src/engine/pace.js";

type PaceEvent = "run" | "lead";

const STEPS = [1440, 360, 180, 60];
const FASTEST = { reddit: 60, x: 60, linkedin: 360, web: 1440 } as const;
const LEAD_AT = new Date("2026-06-01T00:00:00.000Z");

function startAt(source: SignalSource, intervalMinutes: number): PaceState {
  return { intervalMinutes, lastLeadAt: null, runCount: 0, runsSinceLead: 0, source };
}

function after(state: PaceState, event: PaceEvent): PaceState {
  if (event === "lead") {
    return { ...state, lastLeadAt: LEAD_AT, runsSinceLead: 0 };
  }

  const completed = {
    ...state,
    runCount: state.runCount + 1,
    runsSinceLead: state.runsSinceLead + 1,
  };

  return { ...completed, intervalMinutes: nextInterval(completed) };
}

function runs(count: number): PaceEvent[] {
  return Array.from({ length: count }, () => "run");
}

function intervalAfter(state: PaceState, ...events: readonly PaceEvent[]): number {
  return events.reduce(after, state).intervalMinutes;
}

describe("nextInterval", () => {
  it("speeds a search up one step at the fifth run after a lead, and once per lead", () => {
    const reddit = startAt("reddit", 360);
    const lead: PaceEvent[] = ["run", "lead"];

    expect(intervalAfter(reddit, ...lead, ...runs(3))).toBe(360);
    expect(intervalAfter(reddit, ...lead, ...runs(4))).toBe(180);
    expect(intervalAfter(reddit, ...lead, ...runs(9))).toBe(180);
  });

  it("counts a lead graded after the fifth run for the next five", () => {
    const late: PaceEvent[] = [...runs(5), "lead"];

    expect(intervalAfter(startAt("x", 180), ...late, ...runs(4))).toBe(180);
    expect(intervalAfter(startAt("x", 180), ...late, ...runs(5))).toBe(60);
  });

  it.each([
    [9, 180],
    [10, 360],
    [19, 360],
    [20, 1440],
    [40, 1440],
  ])("after %i runs without a lead, 3 hours have become %i minutes", (count, minutes) => {
    expect(intervalAfter(startAt("reddit", 180), ...runs(count))).toBe(minutes);
  });

  it("moves an interval between two steps to the nearest one in its direction", () => {
    expect(intervalAfter(startAt("reddit", 200), "lead", ...runs(5))).toBe(180);
    expect(intervalAfter(startAt("reddit", 200), ...runs(10))).toBe(360);
  });

  it("stays on the steps its source allows and moves at most one per run, whatever happens", () => {
    const search = fc
      .constantFrom(...Object.values(SignalSource))
      .chain((source) =>
        fc
          .constantFrom(...STEPS.filter((step) => step >= FASTEST[source]))
          .map((intervalMinutes) => startAt(source, intervalMinutes)),
      );
    const events = fc.array(
      fc.oneof(
        { weight: 6, arbitrary: fc.constant<PaceEvent>("run") },
        { weight: 1, arbitrary: fc.constant<PaceEvent>("lead") },
      ),
      { maxLength: 150, size: "max" },
    );

    fc.assert(
      fc.property(search, events, (start, sequence) => {
        let state = start;

        for (const event of sequence) {
          const next = after(state, event);

          expect(STEPS).toContain(next.intervalMinutes);
          expect(next.intervalMinutes).toBeGreaterThanOrEqual(FASTEST[start.source]);
          expect(
            Math.abs(STEPS.indexOf(next.intervalMinutes) - STEPS.indexOf(state.intervalMinutes)),
          ).toBeLessThanOrEqual(1);
          state = next;
        }
      }),
    );
  });
});
