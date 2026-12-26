import { describe, expect, it } from "vitest";
import { engineConstants } from "../../../../src/engine/constants.js";
import {
  fitOf,
  type PersonVerdict,
  PersonVerdictSchema,
} from "../../../../src/engine/grading/engagement-fit.js";
import { leadScore } from "../../../../src/engine/grading/lead-score.js";

const FACTS = ["seniority", "companyKind", "companySize", "place"] as const;
const NOW = new Date("2026-12-26T08:00:00.000Z");
const { role, ruledOut, seniority } = PersonVerdictSchema.shape;

const everyVerdict: PersonVerdict[] = role.options.flatMap((work) =>
  ruledOut.options.flatMap((ruling) =>
    FACTS.reduce<PersonVerdict[]>(
      (verdicts, fact) =>
        verdicts.flatMap((verdict) =>
          seniority.options.map((value) => ({ ...verdict, [fact]: value })),
        ),
      [
        {
          role: work,
          seniority: "unknown",
          companyKind: "unknown",
          companySize: "unknown",
          place: "unknown",
          ruledOut: ruling,
        },
      ],
    ),
  ),
);

function isLead(verdict: PersonVerdict): boolean {
  const reaction = {
    authorHeadline: "Operations lead",
    companyName: null,
    externalId: "reaction:post:person",
    kind: "engaging",
    postedAt: NOW,
  } as const;
  const judged = { company: null, fit: fitOf(verdict), intent: 20 };

  return leadScore(judged, reaction, NOW) >= engineConstants.leadScoreThreshold;
}

describe("fitOf", () => {
  it.each([
    ["the customer's work, nothing else known", { role: "match" }, 75],
    [
      "the customer's work and two known matches",
      { role: "match", place: "match", seniority: "match" },
      85,
    ],
    [
      "the customer's work in another place",
      { role: "match", place: "mismatch", seniority: "match" },
      40,
    ],
    ["a neighbouring job at a company that fits", { role: "near", companyKind: "match" }, 60],
    ["no work stated", { role: "unknown" }, 50],
    ["other work", { role: "other", seniority: "match" }, 20],
    ["other work in another place", { role: "other", place: "mismatch" }, 20],
    ["the customer's work at a competitor", { role: "match", ruledOut: "competitor" }, 5],
  ] as const)("gives %s its own band", (_case, stated, fit) => {
    const nothingKnown = {
      seniority: "unknown",
      companyKind: "unknown",
      companySize: "unknown",
      place: "unknown",
      ruledOut: "no",
    } as const;

    expect(fitOf({ ...nothingKnown, ...stated })).toBe(fit);
  });

  it("makes a lead of exactly those who do the customer's work with nothing known against them", () => {
    expect(everyVerdict).toHaveLength(1620);

    for (const verdict of everyVerdict) {
      const hasMismatch = FACTS.some((fact) => verdict[fact] === "mismatch");

      expect(isLead(verdict)).toBe(
        verdict.role === "match" && verdict.ruledOut === "no" && !hasMismatch,
      );
    }
  });

  it("never decides about a lead by a fact that is not known", () => {
    for (const verdict of everyVerdict) {
      for (const fact of FACTS.filter((name) => verdict[name] === "unknown")) {
        const [match, mismatch] = (["match", "mismatch"] as const).map((value) => ({
          ...verdict,
          [fact]: value,
        }));

        expect(match && isLead(match)).toBe(isLead(verdict));
        expect(match && fitOf(match)).toBeGreaterThanOrEqual(fitOf(verdict));
        expect(mismatch && fitOf(mismatch)).toBeLessThanOrEqual(fitOf(verdict));
      }
    }
  });
});
