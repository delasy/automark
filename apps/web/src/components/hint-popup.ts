import { cn } from "@automark/ui";

export const HINT_POPUP_CLASS = cn(
  "max-w-80 rounded-md bg-fg px-2 py-1.5 text-xs/4 text-bg",
  "transition-[opacity,translate] duration-140 ease-quick",
  "data-ending-style:opacity-0 data-starting-style:opacity-0",
  "data-[side=top]:data-starting-style:translate-y-0.5",
  "data-[side=bottom]:data-starting-style:-translate-y-0.5",
);
