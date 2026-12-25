import { industries } from "@huglead/shared/constants";
import { describe, expect, it } from "vitest";
import { industriesMeant } from "../../../../src/engine/targeting/industries.js";
import { VENDOR_INDUSTRIES } from "../../../../src/engine/targeting/vendor-filters.js";

describe("the industries a vendor label can mean", () => {
  it.each([
    ["Software Development", ["IT services", "Software"]],
    ["software development", ["IT services", "Software"]],
    ["Hospital & Health Care", ["Healthcare", "Nonprofit"]],
    ["Hospitals and Health Care", ["Healthcare", "Nonprofit"]],
    ["Restaurants", ["Agriculture and food", "Hospitality and travel"]],
    ["Law Practice", ["Legal"]],
    ["Farming, Ranching, Forestry", ["Agriculture and food"]],
    ["Venture Capital & Private Equity", ["Accounting and finance"]],
    ["Government Administration", ["Other"]],
  ])("reads %j as %j", (label, expected) => {
    expect([...industriesMeant(label)]).toEqual(expected);
  });

  it.each([
    ["Financial Services", "Insurance"],
    ["Financial Services", "Software"],
    ["Insurance Agencies and Brokerages", "Accounting and finance"],
    ["Loan Brokers", "Real estate"],
    ["Investment Management", "Real estate"],
    ["Consumer Goods", "Agriculture and food"],
    ["Manufacturing", "Agriculture and food"],
    ["Manufacturing", "Automotive"],
    ["Manufacturing", "Healthcare"],
    ["Retail", "Automotive"],
    ["Retail Groceries", "Agriculture and food"],
    ["Wholesale", "Architecture and construction"],
    ["Breweries", "Manufacturing"],
    ["Cosmetics", "E-commerce and retail"],
    ["Real Estate", "Architecture and construction"],
    ["Interior Design", "Architecture and construction"],
    ["Civil Engineering", "Consulting"],
    ["Business Consulting and Services", "Advertising and marketing"],
    ["Business Consulting and Services", "HR and recruiting"],
    ["Business Consulting and Services", "IT services"],
    ["Management Consulting", "Accounting and finance"],
    ["Professional Training and Coaching", "Consulting"],
    ["Design Services", "Advertising and marketing"],
    ["Marketing Services", "Design"],
    ["Technology, Information and Internet", "Advertising and marketing"],
    ["Technology, Information and Media", "Telecommunications"],
    ["IT Services and IT Consulting", "Telecommunications"],
    ["Telecommunications", "IT services"],
    ["Entertainment Providers", "Sports and fitness"],
    ["Transportation, Logistics, Supply Chain and Storage", "Hospitality and travel"],
    ["Hospitals and Health Care", "Nonprofit"],
    ["Education", "Nonprofit"],
    ["Courts of Law", "Legal"],
  ])("reads %j also as %j", (label, industry) => {
    expect([...industriesMeant(label)]).toContain(industry);
  });

  it.each([
    ["Software Development", "Healthcare"],
    ["Software Development", "Accounting and finance"],
    ["Restaurants", "Software"],
    ["Hospitals and Health Care", "Insurance"],
    ["Law Practice", "Accounting and finance"],
    ["Banking", "E-commerce and retail"],
    ["Real Estate", "Software"],
    ["Manufacturing", "Software"],
    ["Retail", "IT services"],
    ["Staffing and Recruiting", "Education"],
    ["Construction", "Manufacturing"],
    ["Financial Services", "Healthcare"],
    ["Government Administration", "Nonprofit"],
  ])("still tells %j from %j", (label, industry) => {
    expect([...industriesMeant(label)]).not.toContain(industry);
  });

  it.each([null, "", "Underwater Basket Weaving", "Software Development and Bakeries", "((("])(
    "does not know %j",
    (label) => {
      expect(industriesMeant(label).size).toBe(0);
    },
  );

  it("knows a label for every industry that can be chosen", () => {
    const labels = [...VENDOR_INDUSTRIES, "Renewables & Environment"];
    const known = new Set(labels.flatMap((label) => [...industriesMeant(label)]));

    expect(industries.filter((industry) => !known.has(industry))).toEqual([]);
  });

  it("knows every name the vendor filters by, but the unclear consumer services", () => {
    expect(VENDOR_INDUSTRIES.filter((label) => industriesMeant(label).size === 0)).toEqual([
      "Consumer Services",
    ]);
  });
});
