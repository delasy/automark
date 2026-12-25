import { productLimits } from "@huglead/shared/constants";
import { UpdateProductBodySchema } from "@huglead/shared/validators";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  competitorAddress,
  foundCompetitor,
  typedCompetitor,
  withCompetitor,
  withTypedCompetitor,
  type Competitor,
  type OwnCompany,
} from "../../src/lib/competitors";

const EMPTY: Competitor = { name: "", domain: null, linkedinUrl: null, xHandle: null };
const GLOBEX: Competitor = { ...EMPTY, name: "Globex, Inc.", domain: "globex.example" };
const INITECH: Competitor = {
  ...EMPTY,
  name: "Initech",
  linkedinUrl: "https://linkedin.com/company/initech",
};
const OWN: OwnCompany = {
  ownAccounts: {
    companyLinkedinUrl: "https://linkedin.com/company/fern-studio",
    companyXHandle: null,
    personalLinkedinUrl: null,
    personalXHandle: null,
    confirmed: [],
  },
  website: "https://www.fernstudio.example/",
};

function added(competitors: readonly Competitor[], text: string): string | null {
  return withCompetitor(competitors, typedCompetitor(text), OWN).problem;
}

describe("typedCompetitor", () => {
  it.each<[string, Partial<Competitor>]>([
    ["Globex", { name: "Globex" }],
    ["  Acme,   Inc. ", { name: "Acme, Inc." }],
    ["Globex.example", { domain: "globex.example", name: "Globex.example" }],
    [
      "https://www.globex.example/pricing?plan=1",
      { domain: "globex.example", name: "globex.example" },
    ],
    [
      "linkedin.com/company/Vandelay-Imports/about/",
      { linkedinUrl: "https://linkedin.com/company/vandelay-imports", name: "vandelay imports" },
    ],
    [
      "https://de.linkedin.com/company/m%C3%BCller-druck",
      { linkedinUrl: "https://linkedin.com/company/m%c3%bcller-druck", name: "m\u00fcller druck" },
    ],
  ])("reads %j", (text, competitor) => {
    expect(typedCompetitor(text)).toEqual({ ...EMPTY, ...competitor });
  });

  it.each([
    "",
    "   ",
    "linkedin.com/in/jane-doe",
    "x.com/globex",
    "jane@globex.example",
    "http://localhost:3000",
    "https://www.facebook.com/globex",
    `linkedin.com/company/${"a".repeat(productLimits.account.MAX_LENGTH)}`,
  ])("has no company in %j", (text) => {
    expect(typedCompetitor(text)).toBeNull();
  });

  it("answers nothing, or a competitor that can be saved as it is", () => {
    const text = fc.oneof(
      fc.string({ unit: "binary" }),
      fc.webUrl(),
      fc.string({ unit: "binary" }).map((page) => `linkedin.com/company/${page}`),
      fc.constantFrom("linkedin.com/company/%E0%A4%A", "linkedin.com/company/---"),
    );

    fc.assert(
      fc.property(text, (typed) => {
        const competitor = typedCompetitor(typed);
        const competitors = competitor === null ? [] : [competitor];

        expect(UpdateProductBodySchema.safeParse({ competitors }).data).toEqual({ competitors });
      }),
    );
  });
});

describe("withCompetitor", () => {
  it("adds a new company after the others", () => {
    const found = foundCompetitor({
      linkedinUrl: "https://linkedin.com/company/hooli",
      name: "Hooli",
    });

    expect(withCompetitor([GLOBEX], found, OWN)).toEqual({
      competitors: [GLOBEX, { ...EMPTY, ...found }],
      name: "Hooli",
      problem: null,
    });
    expect(withCompetitor([], GLOBEX, null).competitors).toEqual([GLOBEX]);
  });

  it.each([
    ["the same website", "http://globex.example/about", GLOBEX.name],
    ["the same name in other letters", "GLOBEX", GLOBEX.name],
    ["the same name with another legal form", "Globex Ltd.", GLOBEX.name],
    ["the same page", "https://www.linkedin.com/company/initech/posts", INITECH.name],
  ])("refuses a repeat: %s", (_case, text, name) => {
    expect(added([GLOBEX, INITECH], text)).toBe(`You already have "${name}".`);
  });

  it.each<[string, Partial<Competitor>, Partial<Competitor>]>([
    [
      "another LinkedIn page",
      { linkedinUrl: "https://linkedin.com/company/mercury" },
      { linkedinUrl: "https://linkedin.com/company/mercury-bank" },
    ],
    ["another website", { domain: "mercury.example" }, { domain: "mercury-bank.example" }],
  ])("keeps two companies with one name apart by %s", (_case, left, right) => {
    const first = { ...EMPTY, name: "Mercury", ...left };
    const second = { ...EMPTY, name: "Mercury", ...right };

    expect(withCompetitor([first], second, OWN).competitors).toEqual([first, second]);
  });

  it("keeps pages apart whose names differ only by a legal form", () => {
    const [delta] = withTypedCompetitor([], "linkedin.com/company/delta", OWN);

    expect(delta).toBeDefined();
    expect(added(delta === undefined ? [] : [delta], "linkedin.com/company/delta-co")).toBeNull();
  });

  it("takes the same name for a repeat when only one of the two has the address", () => {
    expect(added([GLOBEX], "linkedin.com/company/globex")).toBe(
      `You already have "${GLOBEX.name}".`,
    );
  });

  it.each([
    "fernstudio.example",
    "https://shop.fernstudio.example/cart",
    "linkedin.com/company/fern-studio",
  ])("refuses the own company: %s", (text) => {
    expect(added([], text)).toBe("That's your own company.");
  });

  it("does not take a website that only ends the same for the own one", () => {
    expect(added([], "notfernstudio.example")).toBeNull();
  });

  it("explains an address that is no company page", () => {
    expect(added([], "linkedin.com/in/jane-doe")).toBe(
      "Use the company's own website, or a page such as linkedin.com/company/acme.",
    );
  });

  it("stops at the limit, and still names a repeat there", () => {
    const names = ["A", "B", "C", "D", "E", "F"];
    const full = names.map((name) => ({ ...EMPTY, name }));

    expect(full).toHaveLength(productLimits.competitors.MAX_ITEMS);
    expect(added(full.slice(1), "G")).toBeNull();
    expect(added(full, "G")).toBe("6 is the most you can add. Remove one to add another.");
    expect(added(full, "f")).toBe('You already have "F".');
  });
});

describe("withTypedCompetitor", () => {
  it("adds what was typed, and keeps the list when it cannot", () => {
    expect(withTypedCompetitor([GLOBEX], "Initech", OWN)).toEqual([
      GLOBEX,
      { ...EMPTY, name: "Initech" },
    ]);
    expect(withTypedCompetitor([GLOBEX], "globex", OWN)).toEqual([GLOBEX]);
    expect(withTypedCompetitor([GLOBEX], "", OWN)).toEqual([GLOBEX]);
  });
});

describe("competitorAddress", () => {
  it.each<[string, Partial<Competitor>, string | null]>([
    ["a website", GLOBEX, "globex.example"],
    ["a LinkedIn page", INITECH, "linkedin.com/company/initech"],
    ["both", { ...GLOBEX, linkedinUrl: INITECH.linkedinUrl }, "globex.example"],
    ["neither", { name: "Initech" }, null],
    ["a website that is also the name", { ...GLOBEX, name: "Globex.example" }, null],
  ])("shows %s", (_case, competitor, address) => {
    expect(competitorAddress({ ...EMPTY, ...competitor })).toBe(address);
  });
});
