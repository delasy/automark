import { cn } from "@huglead/ui";

export const VIEWPORT_OFFSET_PX = 24;
export const MOBILE_VIEWPORT_OFFSET_PX = 16;
export const TOAST_WIDTH_PX = 360;

export const toastSurfaceClassName = cn(
  "flex w-full items-start gap-2.5 rounded-card bg-bg-popover py-3 pr-3 pl-3.5",
  "font-sans text-sm/5 text-fg shadow-popover",
  "has-data-action:grid has-data-action:grid-cols-[auto_minmax(0,1fr)_auto] has-data-action:gap-y-2.5",
);

export const toastIconClassName = cn("col-start-1 row-start-1 mt-px flex size-4.5 shrink-0");

export const toastContentClassName = cn(
  "col-start-2 row-start-1 flex min-w-0 flex-1 flex-col gap-0.5",
);

export const toastActionClassName = cn("col-start-2 row-start-2 justify-self-start");

export const toastCloseClassName = cn("col-start-3 row-start-1");

export const toastTitleClassName = cn("font-medium");

export const toastDescriptionClassName = cn("text-label/5 text-fg-muted");
