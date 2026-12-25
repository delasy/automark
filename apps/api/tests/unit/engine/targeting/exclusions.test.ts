import { companyLegalForms } from "@huglead/shared/constants";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { containsPhrase, textTerms } from "../../../../src/engine/fingerprint.js";
import { companyTerms, isSameCompanyName } from "../../../../src/engine/targeting/company-name.js";
import {
  isExcludedCompany,
  isExcludedWebsite,
} from "../../../../src/engine/targeting/exclusions.js";

const NAME_WORDS = ["Orbit", "Labs", "On", "The", "—", ".", "Größe", "日本"];
const LEGAL_FORMS = ["Inc.", "Co.,", "Ltd.", "GmbH & Co. KG", "S.A.", "A/S", "Pty Ltd", "llc"];

function textOf(words: readonly string[]) {
  return fc.array(fc.constantFrom(...words), { maxLength: 6 }).map((parts) => parts.join(" "));
}

const anyName = fc.oneof(
  textOf([...NAME_WORDS, ...LEGAL_FORMS]),
  textOf(companyLegalForms),
  fc.string({ unit: "binary" }),
);

describe("a company name without its legal form", () => {
  it.each([
    ["Orbit, Inc.", ["orbit"]],
    ["Orbit Labs Co., Ltd.", ["orbit", "labs"]],
    ["Orbit Oy Ab", ["orbit"]],
    ["Orbit GmbH & Co. KG", ["orbit"]],
    ["Orbit GMBH&CO.KG", ["orbit"]],
    ["Orbit Ｉｎｃ．", ["orbit"]],
    ["Orbit Corporation", ["orbit"]],
    ["Inc. Orbit", ["inc", "orbit"]],
    ["Orbit Inc Germany", ["orbit", "inc", "germany"]],
    ["orbit.co", ["orbit", "co"]],
    ["Inc.", ["inc"]],
    ["AB, Inc.", ["ab", "inc"]],
    ["Inc. — Inc.", ["inc", "inc"]],
    ["The Co.", ["the"]],
    ["Best App Ltd", ["best", "app"]],
    ["HP, Inc.", ["hp"]],
    ["non-profit corporation", ["non", "profit", "corporation"]],
    ["corporation a/s", ["corporation", "a", "s"]],
    ["", []],
  ])("reads %j as %j", (name, terms) => {
    expect(companyTerms(name)).toEqual(terms);
  });

  it("never shrinks to nothing or to a legal form alone", () => {
    fc.assert(
      fc.property(anyName, (name) => {
        const typed = textTerms(name);
        const phrase = companyTerms(name);
        const isShorter = phrase.length < typed.length;

        expect(typed.slice(0, phrase.length)).toEqual(phrase);
        expect(phrase.length > 0).toBe(typed.length > 0);
        expect(isShorter && companyLegalForms.includes(phrase.join(""))).toBe(false);
      }),
    );
  });

  it.each<[string, string, boolean]>([
    ["Orbit, Inc.", "Orbit", true],
    ["Orbit", "ORBIT LLC", true],
    ["Orbit Inc.", "Orbit GmbH & Co. KG", true],
    ["Orbit Labs", "Orbit", false],
    ["", "", false],
    ["—", "", false],
  ])("compares %j with %j", (left, right, isSame) => {
    expect(isSameCompanyName(left, right)).toBe(isSame);
  });
});

describe("an exclusion that is a company name", () => {
  it("excludes every company it excluded with the legal form", () => {
    fc.assert(
      fc.property(anyName, anyName, (name, exclusion) => {
        const wasExcluded = containsPhrase(textTerms(name), textTerms(exclusion));
        expect(!wasExcluded || isExcludedCompany(name, [exclusion])).toBe(true);
      }),
    );
  });

  it("answers as before for an exclusion without a legal form", () => {
    fc.assert(
      fc.property(anyName, textOf(NAME_WORDS), (name, exclusion) => {
        expect(companyTerms(exclusion)).toEqual(textTerms(exclusion));
        expect(isExcludedCompany(name, [exclusion])).toBe(
          containsPhrase(textTerms(name), textTerms(exclusion)),
        );
      }),
    );
  });

  it("does not exclude a company whose name only starts with the shortened name", () => {
    expect(isExcludedCompany("Big Data Labs", ["Big corp"])).toBe(false);
    expect(isExcludedCompany("Big Inc.", ["Big corp"])).toBe(true);
  });

  it("matches nothing without a name", () => {
    expect(isExcludedCompany(null, ["Orbit, Inc.", "Inc.", ""])).toBe(false);
    expect(isExcludedCompany("—", ["—", "Inc."])).toBe(false);
  });
});

describe("an exclusion that is a website address", () => {
  it.each([
    "orbit.example",
    "www.orbit.example",
    "https://orbit.example/",
    " HTTPS://ORBIT.EXAMPLE ",
  ])("matches the company website as %j", (exclusion) => {
    expect(isExcludedWebsite("orbit.example", ["agencies", exclusion])).toBe(true);
    expect(isExcludedWebsite("https://www.orbit.example/about", [exclusion])).toBe(true);
  });

  it.each([
    "orbit",
    "other.example",
    "example",
    ".example",
    "*.example",
    "o.bit.example",
    "orbit.example/about",
    "not orbit.example",
    "",
  ])("does not match it as %j", (exclusion) => {
    expect(isExcludedWebsite("orbit.example", [exclusion])).toBe(false);
  });

  it("matches nothing without a website", () => {
    expect(isExcludedWebsite(null, ["orbit.example"])).toBe(false);
    expect(isExcludedWebsite("", ["", "orbit.example"])).toBe(false);
  });
});
