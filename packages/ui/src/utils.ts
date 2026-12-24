import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      radius: [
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
      ],
      tracking: ["body", "snug", "heading", "title", "display", "hero", "price"],
      shadow: [
        "panel",
        "popover",
        "modal",
        "notice",
        "drawer",
        "solid",
        "solid-danger",
        "control",
        "segment",
        "nav",
        "thumb",
        "selected",
        "feature",
        "window",
        "window-sm",
      ],
      text: [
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
        "heading-66",
        "heading-52",
        "heading-46",
        "heading-44",
        "heading-42",
        "heading-40",
        "heading-38",
        "heading-36",
        "heading-28",
        "heading-26",
        "heading-24",
        "heading-20",
        "heading-19",
      ],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export const touchTarget = cn(
  "relative",
  "pointer-coarse:before:absolute pointer-coarse:before:top-1/2 pointer-coarse:before:left-1/2",
  "pointer-coarse:before:size-11 pointer-coarse:before:-translate-x-1/2",
  "pointer-coarse:before:-translate-y-1/2",
);
