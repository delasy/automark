import fc from "fast-check";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Button } from "../src/components/Button.js";
import type { ButtonColor, ButtonSize, ButtonVariant } from "../src/components/button-styles.js";

interface Look {
  color: ButtonColor;
  size: ButtonSize;
  variant: ButtonVariant;
}

const VARIANTS: ButtonVariant[] = ["solid", "outline", "plain", "link", "bare", "row", "secondary"];
const BOXED_VARIANTS: ButtonVariant[] = ["solid", "outline", "plain", "secondary"];
const COLORS: ButtonColor[] = ["primary", "neutral", "strong", "danger"];
const SIZES: ButtonSize[] = ["xs", "sm", "md", "lg", "xl"];
const CTA_CLASSES = ["bg-cta", "hover:bg-cta-hover", "text-cta-fg"];

const size = fc.constantFrom(...SIZES);
const anyLook = fc.record({
  color: fc.constantFrom(...COLORS),
  size,
  variant: fc.constantFrom(...VARIANTS),
});
const otherBoxedLook = fc
  .record({ color: fc.constantFrom(...COLORS), size, variant: fc.constantFrom(...BOXED_VARIANTS) })
  .filter((look) => look.variant !== "solid" || look.color !== "primary");
const asLink = fc.boolean();

function renderButton(look: Look, cta: boolean | undefined, link: boolean): string {
  const props = { ...look, ...(cta === undefined ? {} : { cta }) };

  return renderToStaticMarkup(
    link
      ? createElement(Button, { ...props, href: "/pricing" }, "Start 7-day trial")
      : createElement(Button, props, "Start 7-day trial"),
  );
}

function classesOf(html: string): string[] {
  const classes = /class="([^"]*)"/.exec(html)?.[1] ?? "";

  return classes.split(" ").sort();
}

function without(classes: string[], excluded: string[]): string[] {
  return classes.filter((name) => !excluded.includes(name));
}

function isRadius(name: string): boolean {
  return name === "rounded" || name.startsWith("rounded-");
}

function utilityGroup(name: string): string {
  return name.startsWith("hover:bg-") ? "hover:bg" : name.slice(0, name.indexOf("-"));
}

describe("Button CTA opt-in", () => {
  it("swaps a solid primary button's fill, label and hover for the CTA ones at radius 6", () => {
    fc.assert(
      fc.property(size, asLink, (buttonSize, link) => {
        const look: Look = { color: "primary", size: buttonSize, variant: "solid" };
        const base = classesOf(renderButton(look, undefined, link));
        const cta = classesOf(renderButton(look, true, link));

        expect(without(cta, base)).toEqual(CTA_CLASSES);
        expect(without(base, cta).map(utilityGroup).sort()).toEqual(["bg", "hover:bg", "text"]);
        expect(cta.filter(isRadius)).toEqual(["rounded-md"]);
      }),
    );
  });

  it("keeps every other boxed button's colours and gives it radius 6", () => {
    fc.assert(
      fc.property(otherBoxedLook, asLink, (look, link) => {
        const base = classesOf(renderButton(look, undefined, link));
        const cta = classesOf(renderButton(look, true, link));

        expect(cta.filter((name) => !isRadius(name))).toEqual(
          base.filter((name) => !isRadius(name)),
        );
        expect(cta.filter(isRadius)).toEqual(["rounded-md"]);
      }),
    );
  });

  it("leaves every variant, colour and size as it was when the opt-in is off", () => {
    fc.assert(
      fc.property(anyLook, asLink, (look, link) => {
        const omitted = renderButton(look, undefined, link);

        expect(renderButton(look, false, link)).toBe(omitted);
        expect(classesOf(omitted).filter((name) => name.includes("cta"))).toEqual([]);
      }),
    );
  });
});
