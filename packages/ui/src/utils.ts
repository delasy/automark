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
        "auth",
        "auth-phone",
      ],
      tracking: ["body", "snug", "heading", "display"],
      shadow: [
        "panel",
        "popover",
        "modal",
        "drawer",
        "solid",
        "solid-danger",
        "control",
        "segment",
        "nav",
        "thumb",
      ],
      text: [
        "kbd",
        "chip",
        "dense",
        "label",
        "row",
        "card",
        "title",
        "page",
        "heading-72",
        "heading-64",
        "heading-56",
        "heading-48",
        "heading-40",
        "heading-32",
        "heading-24",
        "heading-20",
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
