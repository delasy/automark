import { companySizes, companyTypes } from "@huglead/shared/constants";
import { describe, expect, it } from "vitest";
import { companyTypesMeant, sizeRange } from "../../../../src/engine/targeting/company-facts.js";

describe("the size of a company", () => {
  it.each([
    ["51-200", 51, 200],
    ["51_200", 51, 200],
    ["51 – 200", 51, 200],
    ["1,001-5,000 employees", 1001, 5000],
    ["250", 250, 250],
    ["1 employees", 1, 1],
    ["12,500", 12_500, 12_500],
    ["10001+", 10_001, Number.POSITIVE_INFINITY],
    ["10,001+ employees", 10_001, Number.POSITIVE_INFINITY],
    [" 11-50 ", 11, 50],
    ["0-1", 0, 1],
  ])("reads %j as %d to %d", (size, min, max) => {
    expect(sizeRange(size)).toEqual({ max, min });
  });

  it.each([
    null,
    "",
    "large",
    "0",
    "200-51",
    "1.5k",
    "1,00",
    "about 200",
    "51-200 people",
    "51-200-500",
    "-5",
    "9".repeat(5000),
  ])("does not know %j", (size) => {
    expect(sizeRange(size)).toBeNull();
  });

  it("reads every size that can be chosen", () => {
    expect(companySizes.filter((size) => sizeRange(size) === null)).toEqual([]);
  });
});

describe("the type of a company", () => {
  it.each([
    ["Privately Held", ["Private company", "Startup", "Education"]],
    ["PRIVATELY_HELD", ["Private company", "Startup", "Education"]],
    ["Public Company", ["Public company", "Education"]],
    ["Nonprofit", ["Nonprofit", "Education"]],
    ["Non Profit", ["Nonprofit", "Education"]],
    ["Government Agency", ["Government", "Education"]],
    ["Educational Institution", ["Education", "Private company", "Nonprofit", "Government"]],
  ])("reads %j as %j", (type, expected) => {
    expect(companyTypesMeant(type)).toEqual(expected);
  });

  it.each([null, "", "Partnership", "Self-Employed", "Sole Proprietorship", "Startup"])(
    "does not know %j",
    (type) => {
      expect(companyTypesMeant(type)).toEqual([]);
    },
  );

  it("can mean every type that can be chosen, but Other", () => {
    const labels = [
      "privately held",
      "public company",
      "nonprofit",
      "government agency",
      "educational",
    ];
    const known = new Set(labels.flatMap(companyTypesMeant));

    expect(companyTypes.filter((type) => !known.has(type))).toEqual(["Other"]);
  });
});
