import { cn } from "@huglead/ui";

export const PLAN_BOX_CLASS = cn("overflow-clip rounded-card bg-bg ring ring-border");

export const PLAN_BOX_BODY_CLASS = cn("flex flex-col p-4 sm:px-5.5 sm:py-5");

export const PLAN_BOX_HEAD_CLASS = cn(
  "grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1.5 sm:gap-y-1.25",
);

export const PLAN_BOX_META_CLASS = cn("max-sm:col-span-2");

export const PLAN_BOX_PRICE_CLASS = cn("flex flex-col items-end sm:row-span-2");

export const PLAN_BOX_ACTIONS_CLASS = cn(
  "mt-4 flex flex-col gap-2 empty:hidden sm:mt-4.5 sm:flex-row sm:flex-wrap",
);

export const PLAN_BOX_STRIP_CLASS = cn(
  "flex flex-col gap-2 border-t border-border bg-bg-elevated px-4 pt-3 pb-3.5",
  "sm:flex-row sm:flex-wrap sm:justify-between sm:px-5.5 sm:py-3.5",
);
