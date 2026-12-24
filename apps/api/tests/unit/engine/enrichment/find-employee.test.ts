import { describe, expect, it } from "vitest";
import { bestEmployee } from "../../../../src/engine/enrichment/find-employee.js";

const ICP = "Heads of support operations at small software companies, and the CEO";

function employee(role: string | null, isFounder = false) {
  return {
    details: { company: null, email: null, location: null, name: null, role },
    isFounder,
  };
}

describe("bestEmployee", () => {
  it.each([
    [
      "the title that shares the most words with the ideal customer",
      [
        employee("Founder", true),
        employee("Director of Support"),
        employee("Director, Support Operations"),
      ],
      2,
    ],
    [
      "words of 4 letters or more, each counted once",
      [employee("CEO and Head of the Company"), employee("Support, support"), employee("Support")],
      1,
    ],
    ["a founder when titles match equally", [employee(null), employee("Chair", true)], 1],
    ["the vendor's order otherwise", [employee("Treasurer"), employee("Chair")], 0],
  ])("goes by %s", (_, employees, best) => {
    expect(bestEmployee(employees, ICP)).toBe(employees[best]);
  });

  it("finds nobody among no one", () => {
    expect(bestEmployee([], ICP)).toBeUndefined();
  });
});
