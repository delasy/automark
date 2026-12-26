import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { blockEnd, blockStart, keepBlocks, replaceTokens } from "../src/blocks.js";

interface TemplatePart {
  readonly name: string;
  readonly content: string;
  readonly between: string;
}

const NameArb = fc.stringMatching(/^\w{1,8}$/);
const PlainTextArb = fc.string({
  unit: fc.constantFrom("a", "Z", "0", " ", "\n", "<", "$&", "$1"),
});
const PartsArb = fc.uniqueArray(
  fc.record<TemplatePart>({ name: NameArb, content: PlainTextArb, between: PlainTextArb }),
  { selector: ({ name }) => name, maxLength: 6 },
);

const TokenArb = fc.constantFrom("{{a}}", "{{b}}", "{{c}}");
const ReplacementsArb = fc.uniqueArray(fc.tuple(TokenArb, fc.oneof(PlainTextArb, TokenArb)), {
  selector: ([token]) => token,
});

describe("keepBlocks", () => {
  it("keeps the content of the named blocks and drops the other blocks whole", () => {
    fc.assert(
      fc.property(PartsArb, fc.infiniteStream(fc.boolean()), (parts, choices) => {
        const kept = new Set(
          parts.filter(() => choices.next().value === true).map(({ name }) => name),
        );
        const template = parts
          .map(
            ({ name, content, between }) => blockStart(name) + content + blockEnd(name) + between,
          )
          .join("");
        const expected = parts
          .map(({ name, content, between }) => (kept.has(name) ? content : "") + between)
          .join("");

        expect(keepBlocks(template, kept)).toBe(expected);
      }),
    );
  });
});

describe("replaceTokens", () => {
  it("fills the known tokens, leaves the unknown ones and never fills a token inside a value", () => {
    fc.assert(
      fc.property(fc.array(TokenArb), ReplacementsArb, (tokens, replacements) => {
        const values = new Map(replacements);
        const expected = tokens.map((token) => values.get(token) ?? token).join("|");

        expect(replaceTokens(tokens.join("|"), replacements)).toBe(expected);
      }),
    );
  });
});
