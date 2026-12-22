import { cn } from "@automark/ui";

export const ROSTER_ROW_CLASS = cn(
  "flex flex-wrap items-center gap-x-3 gap-y-2 p-3 pl-4",
  "sm:col-span-full sm:grid sm:grid-cols-subgrid",
);

export const ROSTER_CONTROLS_CLASS = cn("flex w-full items-center justify-end gap-2 sm:contents");

export const ROSTER_NAME_CLASS = cn("text-sm/4 font-medium text-fg");

export const ROSTER_SUB_CLASS = cn("text-xs/4 text-fg-muted");
