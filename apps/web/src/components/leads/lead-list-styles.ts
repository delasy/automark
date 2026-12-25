import { cn } from "@huglead/ui";

export const LEAD_PANEL_CLASS = cn("overflow-clip rounded-panel bg-bg shadow-panel");

export const LEAD_GRID_CLASS = cn(
  "md:grid md:gap-x-4",
  "md:grid-cols-[minmax(0,1fr)_minmax(0,0.75fr)_minmax(0,1.75fr)_auto_auto_auto_auto]",
);

const LEAD_SUBGRID_CLASS = cn("md:col-span-full md:grid md:grid-cols-subgrid");

export const LEAD_LIST_CLASS = LEAD_SUBGRID_CLASS;

export const LEAD_HEAD_CLASS = cn(
  "h-10 items-center border-b border-border bg-bg-elevated px-5 text-dense/4.75 font-medium",
  "text-fg-muted max-md:hidden",
  LEAD_SUBGRID_CLASS,
);

export const LEAD_ROW_CLASS = cn(
  "relative grid min-h-16 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-3.5",
  "border-t border-border first:border-t-0 md:gap-x-4 md:px-5 md:py-2.5",
  LEAD_SUBGRID_CLASS,
);

export const LEAD_CONTACT_CLASS = cn("flex min-w-0 flex-col max-md:col-span-2");

export const LEAD_COMPANY_CLASS = cn(
  "flex min-w-0 text-dense/4.75 text-fg-soft max-md:order-1 max-md:col-span-3 md:text-sm/5",
);

export const LEAD_REASON_CLASS = cn(
  "flex min-w-0 flex-col gap-0.5 max-md:order-2 max-md:col-span-3 max-md:mt-2",
);

export const LEAD_SCORE_CLASS = cn(
  "text-dense/4.75 text-fg-soft tabular-nums max-md:order-3 max-md:mt-2",
  "md:text-right md:text-sm/5 md:font-medium md:text-fg",
);

export const LEAD_FOUND_CLASS = cn(
  "text-dense/4.75 whitespace-nowrap text-fg-muted max-md:order-4 max-md:mt-2",
);

export const LEAD_ACTION_CLASS = cn("-mr-3 flex justify-end max-md:order-5 max-md:mt-2");

export const LEAD_ANSWER_CLASS = cn("relative z-10 col-span-full mt-2.5 max-md:order-6");
