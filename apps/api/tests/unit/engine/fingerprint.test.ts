import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  competitorDomain,
  queryFingerprint,
  queryTerms,
  type QueryDescription,
} from "../../../src/engine/fingerprint.js";

function phrase(text: string): QueryDescription {
  return { source: "reddit", kind: "asking", spec: { type: "phrase", phrase: text } };
}

const word = fc.oneof(
  fc.string({ unit: fc.constantFrom(..."abnoxyzéüж中7\u01F0\u0390"), minLength: 1, maxLength: 6 }),
  fc.constantFrom("c++", "c#", "f#"),
);
const punctuation = fc.string({ unit: fc.constantFrom(...' .,!?:;()"-/…'), minLength: 1 });

const rewordedPhrase = fc
  .array(fc.record({ before: punctuation, upper: fc.boolean(), word }), {
    minLength: 1,
    maxLength: 6,
  })
  .chain((words) =>
    fc.record({
      original: fc.constant(words.map((entry) => entry.word).join(" ")),
      reworded: fc
        .shuffledSubarray(words, { minLength: words.length })
        .map((shuffled) =>
          shuffled
            .map(({ before, upper, word: term }) => before + (upper ? term.toUpperCase() : term))
            .join(" "),
        ),
    }),
  );

describe("queryFingerprint", () => {
  it("is readable: source, kind and sorted terms", () => {
    expect(queryFingerprint(phrase("Alternative to Notion"))).toBe(
      "reddit:asking:alternative notion to",
    );
  });

  it("never changes with word order, case or punctuation around words", () => {
    fc.assert(
      fc.property(rewordedPhrase, ({ original, reworded }) => {
        expect(queryFingerprint(phrase(reworded))).toBe(queryFingerprint(phrase(original)));
      }),
    );
  });

  it("keeps C, C++ and C# apart", () => {
    expect(queryTerms(phrase("C, C++ (C#)!").spec)).toEqual(["c", "c#", "c++"]);
  });

  it("ignores apostrophes and full-width forms", () => {
    expect(queryTerms(phrase("Orbit doesn’t ＷＯＲＫ").spec)).toEqual(["doesnt", "orbit", "work"]);
    expect(queryTerms(phrase("orbit doesn't work").spec)).toEqual(["doesnt", "orbit", "work"]);
  });

  it("reads a trademark sign as the letters it stands for", () => {
    expect(queryTerms(phrase("Orbit™").spec)).toEqual(["orbittm"]);
  });

  it("uses only the domain of a competitor", () => {
    const linkedinUrl = "https://linkedin.com/company/rival";
    const competitor = (domain: string): QueryDescription => ({
      source: "linkedin",
      kind: "engaging",
      spec: { type: "competitor", domain, linkedinUrl },
    });

    expect(queryFingerprint(competitor("rival.example"))).toBe("linkedin:engaging:rival.example");
    expect(queryFingerprint(competitor("www.Rival.example"))).toBe(
      "linkedin:engaging:rival.example",
    );
    expect(queryFingerprint(competitor("rival"))).toBe("linkedin:engaging:rival");
  });
});

describe("the fingerprint of a search for new followers", () => {
  const followersOf = (domain: string, xHandle: string): QueryDescription => ({
    source: "x",
    kind: "engaging",
    spec: { type: "followers", domain, xHandle },
  });

  it("names the domain and the handle", () => {
    expect(queryFingerprint(followersOf("www.Rival.example", "rival_hq"))).toBe(
      "x:engaging:rival.example @rival_hq",
    );
  });

  it("keeps two competitors with one handle apart, and a new handle from the old one", () => {
    const searches = [
      followersOf("rival.example", "rival_hq"),
      followersOf("twin.example", "rival_hq"),
      followersOf("rival.example", "rival"),
    ];

    expect(new Set(searches.map(queryFingerprint)).size).toBe(searches.length);
  });
});

describe("the fingerprint of a search on an own account", () => {
  it("keeps products, accounts and kinds of engagement apart", () => {
    const specs: QueryDescription["spec"][] = [
      { type: "own_mentions", productId: "p1", xHandle: "orbit" },
      { type: "own_followers", productId: "p1", xHandle: "orbit" },
      { type: "own_mentions", productId: "p2", xHandle: "orbit" },
      { type: "own_mentions", productId: "p1", xHandle: "robin" },
      { type: "own_posts", productId: "p1", linkedinUrl: "https://www.linkedin.com/in/robin" },
      { type: "own_posts", productId: "p2", linkedinUrl: "https://www.linkedin.com/in/robin" },
      { type: "own_posts", productId: "p1", linkedinUrl: "https://www.linkedin.com/company/orbit" },
    ];
    const prints = specs.map((spec) =>
      queryFingerprint({ kind: "engaging_own", source: "x", spec }),
    );

    expect(new Set(prints).size).toBe(specs.length);
  });
});

describe("competitorDomain", () => {
  it.each([
    ["https://www.Rival.example/pricing?x=1", "rival.example"],
    [" rival.example ", "rival.example"],
    ["app.rival.example/login", "app.rival.example"],
    ["rival.example:8080", "rival.example"],
    ["rival", null],
    ["not a host", null],
    ["ftp://rival.example", null],
    [null, null],
  ])("turns %j into %j", (value, domain) => {
    expect(competitorDomain(value)).toBe(domain);
  });
});
