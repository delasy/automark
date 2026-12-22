import { cn } from "../utils.js";

export const checkboxStyles = cn(
  "group/checkbox relative grid shrink-0 place-items-center rounded-sm bg-bg text-accent-fg",
  "inset-ring inset-ring-border-strong",
  "hover:inset-ring-checkbox-hover-line",
  "data-checked:bg-accent data-checked:inset-ring-accent",
  "data-indeterminate:bg-accent data-indeterminate:inset-ring-accent",
  "transition-[background-color,box-shadow] duration-150 ease-quick",
);

export const TICK_STROKE_WIDTH = 3.6;

const strokeDrawMotion = cn(
  "col-start-1 row-start-1 shrink-0",
  "[&_path]:transition-[stroke-dashoffset] [&_path]:delay-30 [&_path]:duration-200",
  "[&_path]:ease-arrival",
);

export const tickDrawBase = cn(
  strokeDrawMotion,
  "[&_path]:[stroke-dasharray:25] [&_path]:[stroke-dashoffset:25]",
);

export const minusDrawBase = cn(
  strokeDrawMotion,
  "[&_path]:[stroke-dasharray:15] [&_path]:[stroke-dashoffset:15]",
);

export const tickDrawnWhenChecked = cn(
  "group-data-checked/checkbox:[&_path]:[stroke-dashoffset:0]",
);
