import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { engineConstants } from "../../../../src/engine/constants.js";
import { leadScore } from "../../../../src/engine/grading/lead-score.js";

const percentage = fc.integer({ min: 0, max: 100 });

describe("leadScore", () => {
  it("rounds the weighted sum down", () => {
    expect(leadScore(90, 80)).toBe(86);
    expect(leadScore(69, 70)).toBe(69);
    expect(leadScore(100, 100)).toBe(100);
  });

  it("makes a lead of someone unknown from an intent of 84, not of 83", () => {
    expect(leadScore(84, 50)).toBe(70);
    expect(leadScore(83, 50)).toBeLessThan(70);
  });

  it("reaches the lead threshold exactly when 6 * intent + 4 * fit is 700 or more", () => {
    fc.assert(
      fc.property(percentage, percentage, (intent, fit) => {
        const isLead = leadScore(intent, fit) >= engineConstants.leadScoreThreshold;
        expect(isLead).toBe(6 * intent + 4 * fit >= 700);
      }),
      { numRuns: 2000 },
    );
  });
});
