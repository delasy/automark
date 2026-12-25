"use client";

import { ChevronUpDownIcon } from "@heroicons/react/24/outline";
import { cn } from "@huglead/ui";
import type { ReactNode } from "react";
import { ComboboxResults, type ComboboxResultsProps } from "./ComboboxResults";

export type ComboboxSize = "md" | "roomy";

const sizeStyles: Readonly<Record<ComboboxSize, string>> = {
  md: cn("min-h-10 text-sm/5 max-sm:min-h-11 max-sm:text-row"),
  roomy: cn("min-h-10.5 text-row/5 max-sm:min-h-11"),
};

interface ComboboxShellProps<T> extends ComboboxResultsProps<T> {
  ariaLabel: string;
  disabled?: boolean;
  errorId?: string;
  id?: string;
  invalid?: boolean;
  size?: ComboboxSize;
  triggerContent: ReactNode;
}

export function ComboboxShell<T>({
  ariaLabel,
  disabled,
  errorId,
  id,
  invalid,
  size = "md",
  triggerContent,
  ...results
}: Readonly<ComboboxShellProps<T>>) {
  const { popup } = results;

  return (
    <div className="relative">
      <button
        aria-describedby={invalid === true ? errorId : undefined}
        aria-expanded={popup.open}
        aria-haspopup="listbox"
        aria-invalid={invalid}
        aria-label={ariaLabel}
        className={cn(
          "inline-flex w-full cursor-pointer items-center justify-between gap-2",
          "rounded-control bg-bg-control py-1.5 pr-2.5 pl-3 text-fg ring outline-none",
          "transition-[background-color,box-shadow,opacity] duration-150 ease-quick",
          "focus-visible:ring-2",
          "disabled:cursor-not-allowed disabled:opacity-60",
          sizeStyles[size],
          popup.open ? "ring-2" : null,
          invalid === true
            ? "ring-danger"
            : cn(
                "focus-visible:ring-accent",
                popup.open ? "ring-accent" : "ring-border-strong hover:ring-control-line",
              ),
        )}
        disabled={disabled}
        id={id}
        onClick={popup.toggle}
        ref={popup.triggerRef}
        type="button"
      >
        {triggerContent}
        <ChevronUpDownIcon className="size-4 shrink-0 text-fg-muted" />
      </button>

      <ComboboxResults {...results} />
    </div>
  );
}
