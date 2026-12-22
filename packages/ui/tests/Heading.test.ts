import fc from "fast-check";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Heading, type HeadingProps } from "../src/components/Heading.js";

type Level = HeadingProps["level"];

const LEVELS: Level[] = [1, 2, 3, 4, 5, 6];
const TRACKING = [
  "tracking-tight",
  "tracking-normal",
  "tracking-wide",
  "tracking-label",
  "tracking-display",
  "tracking-title",
  "tracking-snug",
  "tracking-heading",
  "tracking-heading-tight",
  "tracking-[0.08em]",
  "tracking-[-0.01em]",
];

const level = fc.constantFrom(...LEVELS);
const tracking = fc.constantFrom(...TRACKING);

function trackingClasses(html: string): string[] {
  const classes = /class="([^"]*)"/.exec(html)?.[1] ?? "";

  return classes.split(" ").filter((name) => name.startsWith("tracking-"));
}

describe("Heading", () => {
  it("lets a className tracking replace its level's own", () => {
    fc.assert(
      fc.property(level, tracking, (headingLevel, override) => {
        const html = renderToStaticMarkup(
          createElement(Heading, { className: override, level: headingLevel }, "Title"),
        );

        expect(trackingClasses(html)).toEqual([override]);
      }),
    );
  });
});
