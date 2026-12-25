import { describe, expect, it } from "vitest";
import { statedEmployer } from "../../../../src/engine/grading/headline-jobs.js";

describe("statedEmployer", () => {
  it.each([
    ["Social media manager at Orbit Labs", "Orbit Labs"],
    ["Coffee lover | Head of Growth @Orbit, ex-Nova", "Orbit"],
    ["CMO At Orbit helping brands grow", "Orbit"],
    ["Founder at Orbit. Speaker", "Orbit"],
    ["Marketing lead at Bank of Orbit & Sons", "Bank of Orbit & Sons"],
    ["Designer at orbit.example | Engineer at Nova.io", "Nova.io"],
    ["広報 marketing at 株式会社オービット", "株式会社オービット"],
  ])("reads the employer from %s", (headline, employer) => {
    expect(statedEmployer(headline)).toBe(employer);
  });

  it.each([
    null,
    "",
    "Social media manager",
    "Helping brands at Scale",
    "Marketer at a small studio",
    "Former head of growth at Orbit",
    "Looking for a marketing role at Orbit",
    "Engineer at heart",
    "founder @orbithq",
  ])("finds no employer in %s", (headline) => {
    expect(statedEmployer(headline)).toBeNull();
  });
});
