import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  checkedReason,
  checkMessage,
  type MessageRules,
} from "../../../../src/engine/drafting/message-check.js";

const POST =
  "Every month I chase the same three clients for money, and it's eating my evenings. Any tips?";

const rules: MessageRules = {
  channel: "reply",
  maxLength: 200,
  postText: POST,
  product: { name: "Acme.io", offer: "Reminds late payers, see acme.example/tour" },
  template: {
    text: "Sounds like {signal}. More at https://acme.example or from @acme.",
    instructions: "Sign with hello@acme.example",
  },
};
const email: MessageRules = { ...rules, channel: "email" };

function problemsOf(text: string, given: MessageRules = rules, subject = "Late payers"): string[] {
  return checkMessage({ subject, text }, given).problems;
}

describe("checkMessage", () => {
  it("returns the cleaned message, with a subject for an email only", () => {
    const draft = { subject: " Late\u200B payers ", text: "\u202EWorth a look?\n" };

    expect(checkMessage(draft, rules)).toEqual({
      problems: [],
      subject: null,
      text: "Worth a look?",
    });
    expect(checkMessage(draft, email)).toEqual({
      problems: [],
      subject: "Late payers",
      text: "Worth a look?",
    });
  });

  it.each([
    ["no text", " \u200B", rules, "", ["empty"]],
    ["an email without a subject", "Worth a look?", email, " ", ["empty"]],
    ["a text over the limit", "a".repeat(201), rules, "", ["too_long"]],
    ["a subject over the limit", "Worth a look?", email, "a".repeat(101), ["too_long"]],
    ["a placeholder", "Hi {first_name}", rules, "", ["placeholder"]],
    ["a bracket the template lacks", "Hi [Name", rules, "", ["placeholder"]],
    ["a link in the subject", "Worth a look?", email, "See evil.example", ["link"]],
    [
      "every reason that fits",
      `{ evil.example ${POST}`,
      { ...rules, maxLength: 9 },
      "",
      ["too_long", "placeholder", "link", "copied"],
    ],
  ])("refuses %s", (_case, text, given, subject, problems) => {
    expect(problemsOf(text, given, subject)).toEqual(problems);
  });

  it("accepts a message at the limit, and a bracket the template has", () => {
    const template = { ...rules.template, text: "[Quick one] {signal}" };

    expect(problemsOf("a".repeat(200))).toEqual([]);
    expect(problemsOf("a".repeat(200), email, "a".repeat(100))).toEqual([]);
    expect(problemsOf("[Quick one] Worth a look?", { ...rules, template })).toEqual([]);
  });

  it.each([
    "evil.example",
    "evil．example",
    "acme.example/other",
    "https://acme.example/tour",
    "https://acme.example.evil.example",
    "[acme.example](evil.example)",
    "(//evil)",
    "http://localhost",
    "@evil_corp",
    "@acme_",
    "＠evil",
    "robin@orbit.example",
    "_hello@acme.example",
    "Monday.com",
    "Node.js",
  ])("refuses the link %s", (link) => {
    expect(problemsOf(`Look at ${link}, today`)).toContain("link");
  });

  it.each([
    "https://acme.example",
    "HTTPS://ACME.example/",
    "“@Acme”",
    "(hello@acme.example)",
    "acme.example/tour!",
    "Acme.io",
    "e.g.",
    "3.5",
    "wait...what",
    "and/or",
    "“data:”",
  ])("accepts the word %s", (word) => {
    expect(problemsOf(`Look at ${word}, today`)).toEqual([]);
  });

  it.each([
    ["8 words", "You said: I CHASE the same—three clients, for money!", ["copied"]],
    ["7 words", "You chase the same three clients for money", []],
    ["another apostrophe", "No money and it’s eating my evenings - any tips?", ["copied"]],
    [
      "words in another order",
      "Money for clients: three same evenings, eating my month I chase",
      [],
    ],
  ])("compares %s in a row with the post", (_case, text, problems) => {
    expect(problemsOf(text)).toEqual(problems);
  });

  it("finds copied words in a language without spaces", () => {
    const postText = "毎月同じ三人の顧客に請求書の支払いを催促しています";

    expect(problemsOf(`こんにちは。${postText}`, { ...rules, postText })).toEqual(["copied"]);
    expect(problemsOf("こんにちは。請求書でお困りですか", { ...rules, postText })).toEqual([]);
  });

  it("accepts exactly the messages within the limit, without a brace or a foreign link", () => {
    const allowed = fc.constantFrom(
      "https://acme.example",
      "@ACME",
      "hello@acme.example",
      "acme.io",
      "acme.example/tour",
    );
    const host = fc.domain().filter((domain) => !domain.startsWith("acme."));
    const foreign = fc.oneof(
      host,
      host.map((domain) => `https://${domain}/acme.example`),
      host.map((domain) => `hello@${domain}`),
      fc.stringMatching(/^@[a-z0-9_]{1,15}$/).filter((handle) => handle !== "@acme"),
      allowed.map((link) => `${link}/x`),
    );
    const punctuated = (word: fc.Arbitrary<string>) =>
      fc
        .tuple(fc.constantFrom("", "(", "“", "*"), word, fc.constantFrom("", ".", ",", ")!", "…"))
        .map((parts) => parts.join(""));
    const word = fc.oneof(
      {
        weight: 8,
        arbitrary: fc.record({
          bad: fc.constant(false),
          text: punctuated(fc.stringMatching(/^[a-zé]{1,8}$/)),
        }),
      },
      { weight: 3, arbitrary: fc.record({ bad: fc.constant(false), text: punctuated(allowed) }) },
      { weight: 1, arbitrary: fc.record({ bad: fc.constant(true), text: punctuated(foreign) }) },
      {
        weight: 1,
        arbitrary: fc.record({
          bad: fc.constant(true),
          text: fc.constantFrom("{", "}", "{offer}"),
        }),
      },
    );

    fc.assert(
      fc.property(fc.array(word, { minLength: 1, maxLength: 20 }), (words) => {
        const text = words.map((part) => part.text).join(" ");
        const isGood = text.length <= rules.maxLength && words.every(({ bad }) => !bad);

        expect(problemsOf(text).length === 0).toBe(isGood);
      }),
    );
  });
});

describe("checkedReason", () => {
  it.each([
    ["keeps a good reason", " Asked in\u200B public. ", "Asked in public."],
    ["cuts a long one", "a".repeat(150), "a".repeat(140)],
    ["drops an empty one", " ", null],
    ["drops one with a link", "They like evil.example", null],
    ["drops one with a placeholder", "Because of {signal}", null],
    ["drops one copied from the post", POST, null],
  ])("%s", (_case, reason, expected) => {
    expect(checkedReason(reason, rules)).toBe(expected);
  });
});
