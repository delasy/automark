import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  authorWords,
  describeEngagement,
  engagementReason,
} from "../../../../src/engine/sources/engagement.js";

const DID = "Commented on your company's LinkedIn post";
const POST = "Sign up for our spring plan";

function reasonOf(externalId: string, parts: { post?: string; words?: string }): string {
  return engagementReason({ externalId, text: describeEngagement({ did: DID, ...parts }) });
}

describe("the reason of someone who engaged with an own account", () => {
  it.each([
    ["the words of a comment", "comment:1", { post: POST, words: "Nice\n\nwork" }, "Nice work"],
    ["the words of a mention", "mention:orbit:1", { words: "@orbit hi" }, "@orbit hi"],
    ["the post someone reacted to", "reaction:1:2", { post: POST }, POST],
    ["no link", "comment:1", { post: POST, words: "See https://tern.example now" }, "See now"],
  ])("quotes %s", (_quoted, externalId, parts, quote) => {
    expect(reasonOf(externalId, parts)).toBe(`${DID}: \u201C${quote}\u201D`);
  });

  it("cuts a long quote after a whole word, and a word without an end anywhere", () => {
    const quoteOf = (words: string) => reasonOf("comment:1", { words }).slice(DID.length + 3, -1);
    const long = quoteOf("reminders ".repeat(30));

    expect(long).toMatch(/^(?:reminders )+reminders\u2026$/);
    expect(quoteOf("a".repeat(300))).toMatch(/^a+\u2026$/);
  });

  it.each([
    ["a comment without words, though the post has some", "comment:1", { post: POST, words: " " }],
    ["a follow", "follow:orbit:1", {}],
  ])("says only what happened for %s", (_case, externalId, parts) => {
    expect(reasonOf(externalId, parts)).toBe(DID);
  });

  it("starts with what the person did and fits in 140 characters on one line", () => {
    const words = fc.string({
      unit: fc.constantFrom("a", " ", "\n", "\u{1F680}", "www."),
      maxLength: 400,
      size: "max",
    });

    fc.assert(
      fc.property(words, fc.constantFrom("comment:1", "reaction:1:2"), (text, externalId) => {
        const reason = reasonOf(externalId, { post: text, words: text });

        expect(reason.startsWith(DID)).toBe(true);
        expect(reason.length).toBeLessThanOrEqual(140);
        expect(reason).not.toMatch(/www\.|\n/);
        expect(reason.isWellFormed()).toBe(true);
      }),
    );
  });
});

describe("authorWords", () => {
  it("leaves out what was done and the founder's own post", () => {
    const text = describeEngagement({ did: DID, post: POST, words: "We need this.\n\nSoon." });

    expect(authorWords({ kind: "engaging_own", text })).toBe("We need this.\n\nSoon.");
    expect(authorWords({ kind: "engaging", text })).toBe(text);
  });
});
