import { cn } from "@huglead/ui";

export const ROSTER_GRID_CLASS = cn(
  "grid-cols-1 gap-x-3",
  "md:grid-cols-[3.5rem_minmax(0,1.1fr)_minmax(0,1fr)_minmax(7.25rem,auto)_minmax(3.25rem,auto)]",
  "xl:grid-cols-[3.5rem_18.75rem_minmax(0,1fr)_minmax(7.25rem,auto)_minmax(3.25rem,auto)]",
);

export const ROSTER_SUBGRID_CLASS = cn("md:col-span-full md:grid md:grid-cols-subgrid");

export const ROSTER_ROW_CLASS = cn(
  "flex min-h-15.75 flex-wrap items-center py-2.5 pr-3.5 pl-3.5 max-md:gap-x-2.5",
  "border-t border-border max-md:first:border-t-0 md:px-5 md:py-2",
  ROSTER_SUBGRID_CLASS,
);

export const ROSTER_AVATAR_CLASS = cn("size-9 shrink-0 rounded-full text-dense");

export const ROSTER_PERSON_CLASS = cn("flex min-w-0 flex-1 flex-col md:contents");

const WRAP_ON_PHONE_CLASS = cn(
  "max-md:line-clamp-none max-md:break-normal max-md:wrap-anywhere max-md:whitespace-normal",
);

export const ROSTER_NAME_CLASS = cn(
  "text-row/5.25 font-medium text-fg md:text-sm/5",
  WRAP_ON_PHONE_CLASS,
);

export const ROSTER_SUB_CLASS = cn(
  "text-dense/4.75 text-fg-muted md:text-sm/5",
  WRAP_ON_PHONE_CLASS,
);

export const ROSTER_ROLE_CLASS = cn(
  "flex shrink-0 items-end gap-1 max-md:flex-col md:items-center md:gap-1.5",
);

export const ROSTER_ACTION_CLASS = cn(
  "flex shrink-0 max-md:-mr-1.5 max-md:-ml-0.75 md:justify-end",
);

export const ROSTER_ACTION_GAP_CLASS = cn("max-md:mr-7.5");
