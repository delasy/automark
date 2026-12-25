import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { cn } from "../src/utils.js";

const THEME_TEXT_SIZES = [
  "kbd",
  "chip",
  "dense",
  "label",
  "row",
  "card",
  "prose",
  "lead-sm",
  "lead",
  "title",
  "page",
  "heading-72",
  "heading-66",
  "heading-54",
  "heading-46",
  "heading-44",
  "heading-42",
  "heading-36",
  "heading-28",
  "heading-26",
  "heading-24",
  "heading-20",
  "landing-hero",
  "landing-closing",
  "landing-section",
  "landing-value",
  "landing-score",
  "landing-quote",
  "landing-price",
  "landing-21",
];
const THEME_SHADOWS = [
  "panel",
  "popover",
  "modal",
  "drawer",
  "solid",
  "solid-danger",
  "control",
  "nav",
  "thumb",
  "landing-cta",
  "landing-cta-night",
  "landing-button",
  "landing-button-night",
  "landing-menu",
  "landing-strip",
  "landing-lead",
  "landing-note",
  "landing-rank-1",
  "landing-rank-2",
  "landing-rank-3",
  "landing-reach",
  "landing-setup",
  "landing-price",
  "landing-question",
  "landing-footer",
];
const THEME_RADII = [
  "check",
  "chip",
  "control-sm",
  "control",
  "control-lg",
  "note",
  "card",
  "menu",
  "panel",
  "dialog",
  "feature",
  "auth",
  "auth-phone",
  "landing-control",
  "landing-panel",
  "landing-tile",
  "landing-tail",
];
const BUILT_IN_TEXT_SIZES = ["2xs", "xs", "sm", "base", "lg"];
const BUILT_IN_SHADOWS = ["xs", "sm", "md", "none"];
const BUILT_IN_RADII = ["sm", "md", "full", "none"];

const themeTextSize = fc.constantFrom(...THEME_TEXT_SIZES);
const anyTextSize = fc.constantFrom(...THEME_TEXT_SIZES, ...BUILT_IN_TEXT_SIZES);
const themeShadow = fc.constantFrom(...THEME_SHADOWS);
const anyShadow = fc.constantFrom(...THEME_SHADOWS, ...BUILT_IN_SHADOWS);
const anyRadius = fc.constantFrom(...THEME_RADII, ...BUILT_IN_RADII);
const colour = fc.constantFrom("fg", "fg-muted", "accent-ink", "danger-ink", "bg", "black/10");
const variant = fc.constantFrom("", "hover:", "sm:", "data-checked:", "[&_kbd]:");

function inOrder(first: string, second: string, swap: boolean): [string, string] {
  return swap ? [second, first] : [first, second];
}

describe("cn", () => {
  it("keeps a text colour beside a theme type size, in either order", () => {
    fc.assert(
      fc.property(themeTextSize, colour, variant, fc.boolean(), (size, ink, prefix, swap) => {
        const pair = inOrder(`${prefix}text-${size}`, `${prefix}text-${ink}`, swap);

        expect(cn(...pair)).toBe(pair.join(" "));
      }),
    );
  });

  it("lets a later type size replace an earlier one, theme or built in", () => {
    fc.assert(
      fc.property(anyTextSize, anyTextSize, variant, (first, last, prefix) => {
        expect(cn(`${prefix}text-${first}`, `${prefix}text-${last}`)).toBe(`${prefix}text-${last}`);
      }),
    );
  });

  it("keeps a shadow colour beside a named shadow, in either order", () => {
    fc.assert(
      fc.property(themeShadow, colour, variant, fc.boolean(), (shadow, ink, prefix, swap) => {
        const pair = inOrder(`${prefix}shadow-${shadow}`, `${prefix}shadow-${ink}`, swap);

        expect(cn(...pair)).toBe(pair.join(" "));
      }),
    );
  });

  it("lets a later shadow replace an earlier one, named or built in", () => {
    fc.assert(
      fc.property(anyShadow, anyShadow, variant, (first, last, prefix) => {
        expect(cn(`${prefix}shadow-${first}`, `${prefix}shadow-${last}`)).toBe(
          `${prefix}shadow-${last}`,
        );
      }),
    );
  });

  it("lets a later corner radius replace an earlier one, theme or built in", () => {
    fc.assert(
      fc.property(anyRadius, anyRadius, variant, (first, last, prefix) => {
        expect(cn(`${prefix}rounded-${first}`, `${prefix}rounded-${last}`)).toBe(
          `${prefix}rounded-${last}`,
        );
      }),
    );
  });
});
