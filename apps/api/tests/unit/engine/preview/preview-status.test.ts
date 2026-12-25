import { time } from "@huglead/shared/constants";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  listedAtOf,
  type PreviewLeadProgress,
  type PreviewProgress,
  previewStatusOf,
} from "../../../../src/engine/preview/preview-status.js";

const STARTED = new Date("2026-06-01T00:00:00.000Z");
const FULL = 5;

function after(ms: number): Date {
  return new Date(STARTED.getTime() + ms);
}

function leads(count: number, lead: Partial<PreviewLeadProgress> = {}): PreviewLeadProgress[] {
  return Array.from({ length: count }, () => ({ listedAt: STARTED, isLookedUp: true, ...lead }));
}

function statusOf(data: Partial<PreviewProgress>) {
  return previewStatusOf({
    grades: { found: 12, graded: 12, withoutLead: 0 },
    isPlanning: false,
    leads: [],
    now: after(time.ONE_MINUTE),
    searches: { done: 9, total: 9 },
    startedAt: STARTED,
    ...data,
  });
}

describe("previewStatusOf", () => {
  it.each<[string, Partial<PreviewProgress>]>([
    ["the searches are planned", { isPlanning: true, searches: { done: 0, total: 0 } }],
    ["a search has not run", { searches: { done: 8, total: 9 } }],
    ["a post waits for its grade", { grades: { found: 12, graded: 11, withoutLead: 0 } }],
    ["a good post waits for its lead", { grades: { found: 12, graded: 12, withoutLead: 1 } }],
    [
      "the last posts are read right after the search ended",
      {
        grades: { found: 12, graded: 11, withoutLead: 0 },
        now: after(time.THREE_MINUTES + 44 * time.ONE_SECOND),
      },
    ],
    [
      "the fifth person is looked up, also after the search ended",
      {
        leads: leads(FULL, { listedAt: after(time.THREE_MINUTES), isLookedUp: false }),
        now: after(time.THREE_MINUTES + 59 * time.ONE_SECOND),
      },
    ],
  ])("searches while %s", (_case, data) => {
    expect(statusOf(data)).toBe("searching");
  });

  it.each<[string, Partial<PreviewProgress>]>([
    ["every search ran and every post is read", {}],
    [
      "five leads are found, whatever still waits",
      { leads: leads(5), searches: { done: 1, total: 9 } },
    ],
    [
      "a search has not run after three minutes, but another one did",
      { now: after(time.THREE_MINUTES), searches: { done: 1, total: 9 } },
    ],
    [
      "posts were never read",
      {
        grades: { found: 12, graded: 0, withoutLead: 0 },
        now: after(time.THREE_MINUTES + 45 * time.ONE_SECOND),
      },
    ],
    ["a lookup never ended", { leads: leads(1, { isLookedUp: false }) }],
  ])("is done when %s", (_case, data) => {
    expect(statusOf(data)).toBe("done");
  });

  it("has failed when it is over and nothing was searched, planned or not", () => {
    const now = after(time.THREE_MINUTES);

    expect(statusOf({ searches: { done: 0, total: 0 } })).toBe("failed");
    expect(statusOf({ now, searches: { done: 0, total: 9 } })).toBe("failed");
    expect(statusOf({ leads: leads(1), now, searches: { done: 0, total: 9 } })).toBe("done");
  });

  it("always ends within a minute after the last lead it could find", () => {
    fc.assert(
      fc.property(
        fc.record({
          found: fc.nat({ max: 50 }),
          graded: fc.nat({ max: 50 }),
          isLookedUp: fc.boolean(),
          isPlanning: fc.boolean(),
          leadCount: fc.nat({ max: FULL }),
          total: fc.nat({ max: 9 }),
        }),
        ({ found, graded, isLookedUp, isPlanning, leadCount, total }) => {
          const lastLeadAt = after(time.THREE_MINUTES + time.ONE_MINUTE);

          expect(
            statusOf({
              grades: { found, graded, withoutLead: found },
              isPlanning,
              leads: leads(leadCount, { listedAt: lastLeadAt, isLookedUp }),
              now: new Date(lastLeadAt.getTime() + time.ONE_MINUTE),
              searches: { done: 0, total },
            }),
          ).not.toBe("searching");
        },
      ),
    );
  });
});

describe("listedAtOf", () => {
  const lead = { createdAt: after(10), id: "l_5" };
  const hiddenLead = (foundAt: number, hiddenAt: number, id = "l_1") => ({
    createdAt: after(foundAt),
    id,
    statusChangedAt: after(hiddenAt),
  });

  it.each<[string, number, ReturnType<typeof hiddenLead>[], number]>([
    ["nobody was hidden", 4, [], 10],
    ["it was among the five already", 3, [hiddenLead(1, 90)], 10],
    ["the hidden one was found later", 4, [hiddenLead(11, 90)], 10],
    ["the place was free before it was found", 4, [hiddenLead(1, 5)], 10],
    ["it took the place of a hidden one", 4, [hiddenLead(1, 90)], 90],
    ["the hidden one was found with it, but comes first", 4, [hiddenLead(10, 90)], 90],
    ["the hidden one was found with it, and comes later", 4, [hiddenLead(10, 90, "l_9")], 10],
    ["another one was hidden after that", 3, [hiddenLead(1, 95), hiddenLead(2, 90)], 90],
    ["two made room for it", 4, [hiddenLead(1, 95), hiddenLead(2, 90)], 95],
  ])("counts from the moment the lead was among the first five: %s", (_case, place, hidden, ms) => {
    expect(listedAtOf(lead, place, hidden)).toEqual(after(ms));
  });
});
