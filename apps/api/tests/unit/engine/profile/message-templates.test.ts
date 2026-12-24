import { MessageChannel } from "@huglead/db";
import { containsLink } from "@huglead/shared/utils";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  templateOrDefault,
  type TemplateDraft,
} from "../../../../src/engine/profile/message-templates.js";

const LIMITS = { reply: 280, direct: 300, email: 1000 };

const draft: TemplateDraft = {
  text: "Hi {first_name},\n\n{signal} sounds hard. {offer}. Interested?",
  instructions: "Be brief.",
};

function fragments(...extra: string[]) {
  return fc
    .array(
      fc.oneof(
        fc.constantFrom("{signal}", "{offer}", "{first_name}", " ", "\n", ...extra),
        fc.string({ unit: "binary", maxLength: 30 }),
      ),
      { maxLength: 40 },
    )
    .map((parts) => parts.join(""));
}

describe("templateOrDefault", () => {
  it.each(Object.values(MessageChannel))(
    "keeps a usable %s template up to its limit",
    (channel) => {
      const text = `{signal} ${"a ".repeat(500)}`.slice(0, LIMITS[channel] - 1).concat("b");
      const longest = { text, instructions: "c ".repeat(250).slice(0, 499).concat("c") };

      expect(templateOrDefault(channel, draft)).toEqual(draft);
      expect(templateOrDefault(channel, longest)).toEqual(longest);
      expect(templateOrDefault(channel, { ...longest, text: `${text}b` })).not.toHaveProperty(
        "instructions",
        longest.instructions,
      );
    },
  );

  it.each<[string, Partial<TemplateDraft>]>([
    ["no {signal}", { text: "Hi {first_name}, {offer}?" }],
    ["an unknown placeholder", { text: "{signal} at {company}" }],
    ["a stray brace", { text: "{signal} {offer" }],
    ["a doubled brace", { text: "{{signal}}" }],
    ["a link", { text: "{signal}? See acme.com" }],
    ["a link hidden by an invisible character", { text: "{signal}? See htt\u200Bps://acme" }],
    ["empty instructions", { instructions: " \u200B" }],
    ["long instructions", { instructions: "a ".repeat(251) + "a" }],
    ["a placeholder in the instructions", { instructions: "Mention {signal}." }],
    ["a link in the instructions", { instructions: "Send them to www.acme.example." }],
  ])("replaces both halves when the draft has %s", (_case, change) => {
    const { instructions, text } = templateOrDefault("reply", { ...draft, ...change });

    expect(text).toBe(
      'Sounds like {signal}. We built something for exactly that: {offer}. Want the short version? A "yes" is enough.',
    );
    expect(instructions).toMatch(/^Open with their situation, in their words\./);
  });

  it("returns a template that fits its channel for any draft", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...Object.values(MessageChannel)),
        fragments("{", "}", "{link}", "https://", "www.", "acme.com"),
        fragments("{", "}", "https://", "acme.com"),
        (channel, text, instructions) => {
          const template = templateOrDefault(channel, { text, instructions });
          const withoutPlaceholders = template.text.replaceAll(
            /\{(signal|offer|first_name)\}/g,
            " ",
          );
          const words = `${withoutPlaceholders} ${template.instructions}`.split(/\s+/);

          expect(template.text).toContain("{signal}");
          expect(template.text.length).toBeLessThanOrEqual(LIMITS[channel]);
          expect(template.instructions.length).toBeGreaterThan(0);
          expect(template.instructions.length).toBeLessThanOrEqual(500);
          expect(words.join(" ")).not.toMatch(/[{}]/);
          expect(words.filter((word) => containsLink(word))).toEqual([]);
        },
      ),
    );
  });
});
