import type { Signal } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { engineConstants } from "../../../../src/engine/constants.js";
import { leadScore } from "../../../../src/engine/grading/lead-score.js";

type Found = Pick<Signal, "authorHeadline" | "companyName" | "externalId" | "kind" | "postedAt">;

const NOW = new Date("2026-12-24T08:00:00.000Z");

const percentage = fc.integer({ min: 0, max: 100 });
const buyingEvent = fc.constantFrom("funding", "hiring", "job_change");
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
  { daysOld = 0, externalId = "post" }: { daysOld?: number; externalId?: string } = {},
): number {
  const postedAt = new Date(NOW.getTime() - daysOld * time.ONE_DAY);
  const signal: Found = { authorHeadline, companyName, externalId, kind, postedAt };

  return leadScore({ company, fit, intent }, signal, NOW);
}

describe("leadScore", () => {
  it("is six parts intent and four parts fit, rounded down, for a post of the last week", () => {
    const kind = fc.constantFrom("asking", "complaining", "describing", "launch");
    const daysOld = fc.integer({ min: 0, max: 7 });

    fc.assert(
      fc.property(kind, names, percentage, percentage, daysOld, (...input) => {
        const [found, known, intent, fit, days] = input;
        expect(scoreOf(found, known, intent, fit, { daysOld: days })).toBe(weighted(intent, fit));
      }),
      { numRuns: 2000 },
    );
  });

  it("counts an event of someone known as a described need when the intent is over 10", () => {
    const intentOver10 = fc.integer({ min: 11, max: 100 });

    fc.assert(
      fc.property(buyingEvent, names, intentOver10, percentage, (...input) => {
        const [, , intent, fit] = input;
        expect(scoreOf(...input)).toBe(weighted(Math.max(intent, 70), fit));
      }),
      { numRuns: 2000 },
    );
  });

  it("changes nothing for an event of someone unknown or with an intent of 10 or less", () => {
    const unknown = fc.tuple(buyingEvent, fc.tuple(nameless, nameless, nameless), percentage);
    const notBuyer = fc.tuple(buyingEvent, names, fc.integer({ min: 0, max: 10 }));

    fc.assert(
      fc.property(fc.oneof(unknown, notBuyer), percentage, ([kind, known, intent], fit) => {
        expect(scoreOf(kind, known, intent, fit)).toBe(weighted(intent, fit));
      }),
      { numRuns: 2000 },
    );
  });

  it("goes by the fit alone for a reaction or a follow, whatever intent the model answered", () => {
    const engagement = { externalId: "reaction:post:person" };

    fc.assert(
      fc.property(percentage, percentage, (intent, fit) => {
        const score = scoreOf("engaging", ["Operations lead"], intent, fit, engagement);

        expect(score).toBe(weighted(70, fit));
        expect(score >= engineConstants.leadScoreThreshold).toBe(fit >= 70);
      }),
    );
  });

  it("counts more for a comment only when its words show more need", () => {
    const comment = { externalId: "comment:1" };

    expect(scoreOf("engaging", ["Operations lead"], 5, 70, comment)).toBe(70);
    expect(scoreOf("engaging", ["Operations lead"], 95, 70, comment)).toBe(85);
    expect(scoreOf("engaging", [null], 95, 70, comment)).toBe(85);
  });

  it("scores engagement with an own account like engagement with a competitor", () => {
    const externalId = fc.constantFrom("comment:1", "reaction:1:2", "follow:orbit:1");
    const known = fc.constantFrom(["Operations lead"], [null]);

    fc.assert(
      fc.property(known, percentage, percentage, externalId, (names, intent, fit, id) => {
        const score = scoreOf("engaging", names, intent, fit, { externalId: id });

        expect(scoreOf("engaging_own", names, intent, fit, { externalId: `${id}:own:p` })).toBe(
          score,
        );
      }),
    );
    const mention = { externalId: "mention:orbit:1:own:p" };
    expect(scoreOf("engaging_own", ["Operations lead"], 95, 70, mention)).toBe(85);
  });

  it("finds no lead in the reaction of someone it knows nothing about", () => {
    expect(scoreOf("engaging", [" | "], 100, 100, { externalId: "reaction:1:2" })).toBe(40);
  });

  it("takes up to 15 points off a post that is older than a week, evenly until it is 30 days old", () => {
    const at = (daysOld: number) => scoreOf("asking", [], 90, 90, { daysOld });

    expect([7, 18.5, 30, 45].map(at)).toEqual([90, 82, 75, 75]);
    expect(scoreOf("asking", [], 0, 10, { daysOld: 30 })).toBe(0);
  });

  it("does not hold the age of news or a reaction against it", () => {
    expect(scoreOf("funding", ["Orbit"], 80, 80, { daysOld: 30 })).toBe(80);
    expect(scoreOf("engaging", ["Orbit"], 0, 80, { daysOld: 30 })).toBe(74);
  });
});
