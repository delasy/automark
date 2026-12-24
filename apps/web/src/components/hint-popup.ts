import { cn } from "@huglead/ui";

export const HINT_POPUP_CLASS = cn(
  "max-w-80 rounded-control-sm bg-fg px-2.5 py-1.5 text-chip/4.5 text-bg",
  "transition-[opacity,translate] duration-140 ease-quick",
  "data-ending-style:opacity-0 data-starting-style:opacity-0",
  "data-[side=top]:data-starting-style:translate-y-0.5",
  "data-[side=bottom]:data-starting-style:-translate-y-0.5",
);
