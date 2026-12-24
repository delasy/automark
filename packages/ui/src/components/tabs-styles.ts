import { cn } from "../utils.js";

export type TabsLook = "pill" | "underline";

export const tabListStyles: Record<TabsLook, string> = {
  pill: cn("relative flex flex-wrap gap-1"),
  underline: cn("relative flex gap-6 border-b border-border"),
};

export const tabFaceStyles = cn(
  "relative text-fg-muted transition-colors duration-150 ease-quick hover:text-fg",
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
);

export const tabStyles: Record<TabsLook, string> = {
  pill: cn("h-7.5 rounded-control-sm px-3 text-sm font-medium"),
  underline: cn("h-10 text-sm font-medium whitespace-nowrap"),
};

export const tabIndicatorStyles: Record<TabsLook, string> = {
  pill: cn(
    "top-0 left-0 rounded-control-sm bg-bg-press",
    "transition-[translate,width,height] duration-260 ease-travel",
  ),
  underline: cn(
    "-bottom-px left-0 h-0.5 bg-accent",
    "transition-[translate,width] duration-280 ease-travel",
  ),
};
