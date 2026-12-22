"use client";

import { cn } from "@automark/ui";
import { CheckIcon } from "@heroicons/react/24/outline";
import type { ReactNode } from "react";

interface ComboboxOptionProps {
  children: ReactNode;
  highlighted: boolean;
  onHighlight: () => void;
  onSelect: () => void;
  selected: boolean;
}

export function ComboboxOption({
  children,
  highlighted,
  onHighlight,
  onSelect,
  selected,
}: Readonly<ComboboxOptionProps>) {
  return (
    <li className="[contain-intrinsic-size:auto_2rem] [content-visibility:auto]">
      <button
        aria-selected={selected}
        className={cn(
          "flex min-h-8 w-full items-center justify-between gap-2 rounded-md px-2 py-1.5",
          "text-left text-sm/5 text-fg transition-colors duration-150 ease-quick outline-none",
          highlighted ? "bg-bg-popover-hover" : null,
        )}
        onClick={onSelect}
        onMouseEnter={onHighlight}
        role="option"
        type="button"
      >
        {children}
        {selected ? <CheckIcon className="size-4 shrink-0 text-accent-ink" /> : null}
      </button>
    </li>
  );
}
