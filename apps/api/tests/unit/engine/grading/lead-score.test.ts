import type { Signal } from "@huglead/db";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { engineConstants } from "../../../../src/engine/constants.js";
import { leadScore } from "../../../../src/engine/grading/lead-score.js";

type Found = Pick<Signal, "authorHeadline" | "companyName" | "kind">;

const percentage = fc.integer({ min: 0, max: 100 });
const eventKind = fc.constantFrom("engaging", "funding", "hiring", "job_change");
const nameless = fc.constantFrom(null, "", "--", " | ");
const names = fc
  .tuple(
    fc.constantFrom(0, 1, 2),
    fc.constantFrom("Operations lead", "Orbit", "経営者"),
    fc.tuple(nameless, nameless, nameless),
  )
  .map(([known, name, others]) => others.map((other, index) => (index === known ? name : other)));

function weighted(intent: number, fit: number): number {
  return Math.floor((6 * intent + 4 * fit) / 10);
}

function scoreOf(
  kind: Found["kind"],
  [authorHeadline = null, companyName = null, company = null]: readonly (string | null)[],
  intent: number,
  fit: number,
): number {
  return leadScore({ company, fit, intent }, { authorHeadline, companyName, kind });
}

describe("leadScore", () => {
  it("is six parts intent and four parts fit, rounded down, for every search but one for events", () => {
    const kind = fc.constantFrom("asking", "complaining", "describing", "launch");

    fc.assert(
      fc.property(kind, names, percentage, percentage, (...input) => {
        const [, , intent, fit] = input;
        expect(scoreOf(...input)).toBe(weighted(intent, fit));
      }),
      { numRuns: 2000 },
    );
  });

  it("counts an event of someone known as a described need when the intent is over 10", () => {
    const intentOver10 = fc.integer({ min: 11, max: 100 });

    fc.assert(
      fc.property(eventKind, names, intentOver10, percentage, (...input) => {
        const [, , intent, fit] = input;
        expect(scoreOf(...input)).toBe(weighted(Math.max(intent, 70), fit));
      }),
      { numRuns: 2000 },
    );
  });

  it.each([
    [11, 70, true],
    [70, 70, true],
    [11, 69, false],
    [10, 100, false],
  ])("with an intent of %i and a fit of %i, says %s to a lead from an event", (intent, fit, is) => {
    const score = scoreOf("engaging", ["Operations lead"], intent, fit);

    expect(score >= engineConstants.leadScoreThreshold).toBe(is);
  });

  it("changes nothing for an event of someone unknown or with an intent of 10 or less", () => {
    const unknown = fc.tuple(eventKind, fc.tuple(nameless, nameless, nameless), percentage);
    const notBuyer = fc.tuple(eventKind, names, fc.integer({ min: 0, max: 10 }));

    fc.assert(
      fc.property(fc.oneof(unknown, notBuyer), percentage, ([kind, known, intent], fit) => {
        expect(scoreOf(kind, known, intent, fit)).toBe(weighted(intent, fit));
      }),
      { numRuns: 2000 },
    );
  });
});
