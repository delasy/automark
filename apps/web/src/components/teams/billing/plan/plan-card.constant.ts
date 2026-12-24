import { cn } from "@huglead/ui";

export const PLAN_CARD_CLASS = cn("overflow-clip rounded-card bg-bg ring ring-border");

export const PLAN_CARD_BODY_CLASS = cn("flex flex-col items-start p-4 sm:px-5.5 sm:py-5");

export const PLAN_CARD_HEAD_CLASS = cn(
  "flex flex-wrap items-center gap-x-2 gap-y-1.5 sm:gap-x-2.5",
);

export const PLAN_CARD_LINE_CLASS = cn("mt-1.5 sm:mt-1");

export const PLAN_CARD_FOOTER_CLASS = cn(
  "flex flex-col gap-2 border-t border-border bg-bg-elevated px-4 pt-2.75 pb-3.5",
  "sm:flex-row sm:flex-wrap sm:justify-between sm:px-5.5 sm:pt-3.25",
);
