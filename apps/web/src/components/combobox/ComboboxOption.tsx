"use client";

import { CheckIcon } from "@heroicons/react/24/outline";
import { cn } from "@huglead/ui";
import type { ReactNode } from "react";

interface ComboboxOptionProps {
  children: ReactNode;
  highlighted: boolean;
  id: string;
  onHighlight: () => void;
  onSelect: () => void;
  selected: boolean;
}

export function ComboboxOption({
  children,
  highlighted,
  id,
  onHighlight,
  onSelect,
  selected,
}: Readonly<ComboboxOptionProps>) {
  return (
    <li
      className="[contain-intrinsic-size:auto_2.25rem] [content-visibility:auto]"
      role="presentation"
    >
      <button
        aria-selected={selected}
        className={cn(
          "flex min-h-9 w-full items-center justify-between gap-2.5 rounded-control-sm px-2.5 py-2",
          "text-left text-sm/5 text-fg transition-colors duration-150 ease-quick outline-none",
          "pointer-coarse:min-h-11",
          highlighted ? "bg-bg-popover-hover" : null,
          selected ? "bg-accent-wash font-medium" : null,
        )}
        id={id}
        onClick={onSelect}
        onMouseEnter={onHighlight}
        role="option"
        tabIndex={-1}
        type="button"
      >
        {children}
        {selected ? <CheckIcon className="size-4 shrink-0 text-accent" /> : null}
      </button>
    </li>
  );
}
