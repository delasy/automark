import { describe, expect, it } from "vitest";
import { isStaffOf, statedEmployer } from "../../../../src/engine/grading/headline-jobs.js";

describe("statedEmployer", () => {
  it.each([
    ["Social media manager at Orbit Labs", "Orbit Labs"],
    ["Coffee lover | Head of Growth @Orbit, ex-Nova", "Orbit"],
    ["Director of Paid Social At Orbit - helping brands grow", "Orbit"],
    ["Working at Orbit (part-time)", "Orbit"],
    ["Procurement buyer at Clay Orbit", "Clay Orbit"],
    ["Head of Audit at Orbit and Sons", "Orbit and Sons"],
    ["Marketing lead at Bank of Orbit & Sons Inc.", "Bank of Orbit & Sons Inc"],
    ["Founder at 99orbits 🚀", "99orbits"],
    ["Head of Growth at Scale Orbit", "Scale Orbit"],
    ["Designer at orbit.example | Engineer at Nova.io", "Nova.io"],
    ["広報 marketing at 株式会社オービット", "株式会社オービット"],
  ])("reads the employer from %s", (headline, employer) => {
    expect(statedEmployer(headline)).toBe(employer);
  });

  it.each([
    null,
    "",
    "Social media manager",
    "Marketer at a small studio",
    "Engineer at heart",
    "founder @orbithq",
    "Former head of growth at Orbit",
    "Looking for a marketing role at Orbit",
    "Seeking product roles at Orbit",
    "Marketing student at University of Orbit",
    "I help every founder at Orbit",
    "Helping sales teams at B2B SaaS companies grow",
    "Speaker at Orbit",
    "Trusted by every buyer in retail at Orbit",
    "Founder at 19",
    "Founder at Stealth Startup",
    "Freelance designer at Self-Employed",
    "Founder at Orbit and Head of Growth at Nova",
    "Engineer at O.R. Bit",
    "Director at St. Orbit",
    "Director at Banco de Orbit",
    "Director at One Two Three Four Five Six",
    "CMO at Orbit helping brands grow",
    "Founder at Orbit & Angel Investor",
    "CEO at Orbit and Board Member",
    "Driving Growth at Scale",
    "Growth at All Costs",
    "Engineer at Heart",
    "Head of Sales at B2B SaaS Startup",
  ])("finds no employer in %s", (headline) => {
    expect(statedEmployer(headline)).toBeNull();
  });
});

describe("isStaffOf", () => {
  it.each([
    "Engineer at Nova",
    "Coffee lover | Building @Nova",
    "Nova",
    "Founder of Nova - design for studios",
    "CEO at Nova (hiring!)",
  ])("knows a colleague by %s", (headline) => {
    expect(isStaffOf(headline, ["nova"])).toBe(true);
  });

  it.each([
    null,
    "Founder of Nova Health",
    "Ex engineer at Nova",
    "Looking for a role at Nova",
    "Watching every nova",
  ])("does not take %s for one", (headline) => {
    expect(isStaffOf(headline, ["nova"])).toBe(false);
  });

  it("does not take a common word for the company", () => {
    expect(isStaffOf("Helping teams sell at scale", ["scale"])).toBe(false);
  });
});
