import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { legalHeadings } from "../../src/lib/legal-headings";

const LINE_BREAKS = /[\r\n]/gu;

const headingText = fc.oneof(
  fc.string({ unit: "grapheme" }).map((text) => text.replace(LINE_BREAKS, " ").trim()),
  fc.constantFrom("1. Changes", "2. Changes", "Changes 2", "changes-2", "Section", "!!!"),
);

describe("legalHeadings", () => {
  it("lists the ## lines in order, without the section number in the id", () => {
    const content =
      "# Title\n\nIntro.\n\n## 1. Your content\n\nText.\n\n### Detail\n\n## Contact\n";

    expect(legalHeadings(content)).toEqual([
      { id: "your-content", line: 5, text: "1. Your content" },
      { id: "contact", line: 11, text: "Contact" },
    ]);
  });

  it("gives every heading its own id, whatever the headings are", () => {
    fc.assert(
      fc.property(fc.array(headingText), (texts) => {
        const lines = texts.flatMap((text) => [`## ${text}`, "Body text."]);
        const headings = legalHeadings(lines.join("\n"));

        expect(headings.map(({ text }) => text)).toEqual(texts);
        expect(headings.map(({ line }) => lines[line - 1]?.slice(3))).toEqual(texts);
        expect(new Set(headings.map(({ id }) => id)).size).toBe(texts.length);
        expect(headings.every(({ id }) => id !== "" && !/\s/u.test(id))).toBe(true);
      }),
    );
  });
});
