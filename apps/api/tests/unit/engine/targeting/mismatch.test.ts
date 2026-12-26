import { companySizes, companyTypes, industries, targetLocations } from "@huglead/shared/constants";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  isMismatch,
  isOwnEmployee,
  type LookedUpFacts,
  type TargetedProduct,
} from "../../../../src/engine/targeting/mismatch.js";
import { NO_TARGETS } from "../../../helpers/targets.js";

type CompanyFacts = NonNullable<LookedUpFacts["company"]>;

const UNKNOWN_COMPANY: CompanyFacts = {
  country: null,
  domain: "orbit.example",
  industry: null,
  location: null,
  name: null,
  size: null,
  type: null,
};

const TARGETED: TargetedProduct = {
  exclusions: [],
  targetCompanySizes: ["51-200", "201-500"],
  targetCompanyTypes: ["Private company"],
  targetIndustries: ["Software"],
  targetLocations: ["Germany", "North America"],
  targetTitles: ["Operations manager"],
};

function facts(company: Partial<CompanyFacts>, location: string | null = null): LookedUpFacts {
  return { company: { ...UNKNOWN_COMPANY, ...company }, person: { location } };
}

const fitting = facts(
  {
    country: "DE",
    industry: "Software Development",
    name: "Orbit",
    size: "51-200",
    type: "Privately Held",
  },
  "Berlin, Germany",
);

describe("isOwnEmployee", () => {
  const product = {
    name: "Nova Desk",
    ownAccounts: {
      companyLinkedinUrl: "https://www.linkedin.com/company/nova-desk",
      companyXHandle: null,
      personalLinkedinUrl: null,
      personalXHandle: null,
      confirmed: [],
    },
    url: "https://www.novadesk.example/pricing",
  };
  const employed = (
    company: { domain?: string; linkedinUrl?: string; name?: string } | undefined,
    stated: string | null = null,
  ) =>
    isOwnEmployee(
      {
        company: company && { domain: null, linkedinUrl: null, name: null, ...company },
        person: { company: stated },
      },
      product,
    );

  it("knows a colleague by the website, the LinkedIn page or the name of the employer", () => {
    expect(employed({ domain: "novadesk.example", name: "ND Holding" })).toBe(true);
    expect(employed({ domain: "careers.novadesk.example" })).toBe(true);
    expect(employed({ linkedinUrl: "https://linkedin.com/company/Nova-Desk/" })).toBe(true);
    expect(employed({ name: "Nova Desk Ltd" })).toBe(true);
    expect(employed(undefined, "Nova Desk")).toBe(true);
  });

  it("takes nobody else for one, not even at a namesake with another website", () => {
    expect(employed({ domain: "novadesk-studio.example", name: "Nova Desk" })).toBe(false);
    expect(employed({ domain: "orbit.example", name: "Orbit" })).toBe(false);
    expect(employed(undefined)).toBe(false);
  });
});

describe("isMismatch", () => {
  it.each<{ facts: LookedUpFacts; what: string }>([
    { what: "both countries", facts: facts({ country: "FR" }, "Lyon, France") },
    { what: "the country of the company", facts: facts({ country: "France" }) },
    { what: "the place of the company", facts: facts({ location: "Paris, France" }) },
    { what: "the country of the person", facts: facts({}, "Lyon, France") },
    { what: "the industry", facts: facts({ industry: "Hospitals and Health Care" }) },
    { what: "the size", facts: facts({ size: "11-50" }) },
    { what: "an exact headcount", facts: facts({ size: "12,000" }) },
    { what: "the type", facts: facts({ type: "Public Company" }) },
    {
      what: "one fact while all the others fit",
      facts: facts({ ...fitting.company, size: "10001+" }, "Berlin, Germany"),
    },
  ])("hides a lead when $what is known and outside", (lead) => {
    expect(isMismatch(lead.facts, TARGETED)).toBe(true);
  });

  it.each<{ facts: LookedUpFacts; what: string }>([
    { what: "everything fits", facts: fitting },
    { what: "nothing is known about the company", facts: facts({}) },
    { what: "there is no company", facts: { company: undefined, person: { location: null } } },
    { what: "there is no person and no company", facts: { company: undefined, person: null } },
    {
      what: "only the person is in a chosen place",
      facts: facts({ country: "FR" }, "Berlin, Germany"),
    },
    {
      what: "only the company is in a chosen place",
      facts: facts({ country: "DE" }, "Lyon, France"),
    },
    { what: "the place is a state, not a country", facts: facts({}, "Atlanta, Georgia") },
    { what: "the place ends in a shared code", facts: facts({}, "Gary, IN") },
    { what: "a district is named too", facts: facts({}, "Back Bay, Boston, MA") },
    { what: "two states are named", facts: facts({}, "New York, NY, IL") },
    { what: "several cities are named", facts: facts({}, "London, New York, Singapore") },
    {
      what: "the company's place ends in a shared code",
      facts: facts({ location: "Venice Beach, Los Angeles, CO" }),
    },
    {
      what: "the company's own country and place disagree",
      facts: facts({ country: "FR", location: "Madrid, Spain" }),
    },
    { what: "the industry has no clear meaning", facts: facts({ industry: "Consumer Services" }) },
    { what: "the industry can mean a chosen one", facts: facts({ industry: "Computer Games" }) },
    { what: "the size cannot be read", facts: facts({ size: "a few hundred" }) },
    { what: "the size overlaps a chosen one", facts: facts({ size: "100-250" }) },
    { what: "the type is unclear", facts: facts({ type: "Partnership" }) },
  ])("keeps a lead when $what", (lead) => {
    expect(isMismatch(lead.facts, TARGETED)).toBe(false);
  });

  it("does not hide a lead in a chosen territory of another country", () => {
    const product = { ...TARGETED, targetLocations: ["Puerto Rico"] };

    expect(isMismatch(facts({}, "San Juan, PR, US"), product)).toBe(false);
    expect(isMismatch(facts({}, "Boston, MA, US"), product)).toBe(true);
  });

  it("does not hide a lead for another job title", () => {
    const person = { location: null, role: "Nurse" };

    expect(isMismatch({ company: undefined, person }, TARGETED)).toBe(false);
  });

  it("does not hide a lead for a chosen size it cannot read", () => {
    const product = { ...TARGETED, targetCompanySizes: ["huge"] };

    expect(isMismatch(facts({ size: "11-50" }), product)).toBe(false);
  });

  it("treats a private company as a possible startup", () => {
    const startups = { ...NO_TARGETS, exclusions: [], targetCompanyTypes: ["Startup"] };

    expect(isMismatch(facts({ type: "Privately Held" }), startups)).toBe(false);
    expect(isMismatch(facts({ type: "Public Company" }), startups)).toBe(true);
  });

  it.each(["Privately Held", "Public Company", "Government Agency", "Nonprofit", "Educational"])(
    "treats a company of the type %j as a possible school",
    (type) => {
      const schools = { ...NO_TARGETS, exclusions: [], targetCompanyTypes: ["Education"] };

      expect(isMismatch(facts({ type }), schools)).toBe(false);
    },
  );

  it.each([
    ["Educational", "Private company", false],
    ["Educational", "Nonprofit", false],
    ["Educational", "Government", false],
    ["Educational", "Startup", true],
    ["Educational", "Public company", true],
    ["Privately Held", "Nonprofit", true],
    ["Privately Held", "Government", true],
    ["Public Company", "Private company", true],
    ["Government Agency", "Private company", true],
    ["Nonprofit", "Private company", true],
  ])("answers for the type %j and the chosen type %j: %j", (type, chosen, expected) => {
    const product = { ...NO_TARGETS, exclusions: [], targetCompanyTypes: [chosen] };

    expect(isMismatch(facts({ type }), product)).toBe(expected);
  });

  it("accepts any industry and any type with Other", () => {
    const open = {
      ...TARGETED,
      targetCompanyTypes: ["Government", "Other"],
      targetIndustries: ["Legal", "Other"],
    };

    expect(isMismatch(facts({ industry: "Restaurants", type: "Public Company" }), open)).toBe(
      false,
    );
  });

  it.each([
    ["the name", ["orbit labs"]],
    ["a part of the name", ["Orbit"]],
    ["the website", ["https://orbit.example"]],
    ["the name with another legal form", ["Orbit Labs, Inc."]],
  ])("hides a lead whose company is excluded by %s", (_, exclusions) => {
    expect(isMismatch(facts({ name: "Orbit Labs" }), { ...TARGETED, exclusions })).toBe(true);
  });

  it("does not hide a lead for an exclusion that names another company or nothing", () => {
    const exclusions = [
      "Orb",
      "bit",
      "labs.example",
      "...",
      "(",
      "Orbit Labs Germany",
      "Orbit GmbH & Co. KG",
    ];

    expect(isMismatch(facts({ name: "Orbit Labs" }), { ...TARGETED, exclusions })).toBe(false);
  });

  it("compares a company with an exclusion without the legal form of either", () => {
    const isExcluded = (name: string, exclusion: string) =>
      isMismatch(facts({ name }), { ...TARGETED, exclusions: [exclusion] });

    expect(isExcluded("HP LLC", "HP, Inc.")).toBe(true);
    expect(isExcluded("Hewlett HP LLC", "HP, Inc.")).toBe(false);
    expect(isExcluded("Orbit Co", "Co., Ltd.")).toBe(false);
    expect(isExcluded("Orbit Inc.", "Inc.")).toBe(true);
    expect(isExcluded("Inc.", "Orbit, Inc.")).toBe(false);
  });

  it("hides nothing without targets, whatever was looked up and excluded", () => {
    const text = fc.option(
      fc.oneof(
        fc.string(),
        fc.constantFrom("France", "FR", "Restaurants", "10001+", "Public Company", "Orbit"),
      ),
    );
    const company = fc.record({
      country: text,
      domain: fc.constant("orbit.example"),
      industry: text,
      location: text,
      name: text,
      size: text,
      type: text,
    });

    fc.assert(
      fc.property(company, text, fc.array(fc.string()), (found, location, words) => {
        const product = { ...NO_TARGETS, exclusions: ["orbit", "orbit.example", ...words] };
        expect(isMismatch({ company: found, person: { location } }, product)).toBe(false);
      }),
    );
  });

  it("never hides a lead nothing is known about, whatever is chosen", () => {
    const product = fc.record({
      exclusions: fc.array(fc.string()),
      targetCompanySizes: fc.subarray([...companySizes]),
      targetCompanyTypes: fc.subarray([...companyTypes]),
      targetIndustries: fc.subarray([...industries]),
      targetLocations: fc.subarray([...targetLocations]),
      targetTitles: fc.array(fc.string()),
    });

    fc.assert(
      fc.property(product, (chosen) => {
        expect(isMismatch({ company: undefined, person: null }, chosen)).toBe(false);
        expect(
          isMismatch({ company: undefined, person: { location: "Atlanta, Georgia" } }, chosen),
        ).toBe(false);
      }),
    );
  });
});
