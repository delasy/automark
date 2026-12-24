"use client";

import { type KeyboardEvent, type ReactNode, useRef } from "react";
import { useSlidingIndicator } from "../hooks/useSlidingIndicator.js";
import { cn, touchTarget } from "../utils.js";

type SegmentedControlSize = "icon" | "md" | "sm";

export interface SegmentedControlOption<T extends string> {
  "aria-label"?: string;
  label: ReactNode;
  value: T;
}

export interface SegmentedControlProps<T extends string> {
  "aria-label": string;
  className?: string;
  disabled?: boolean;
  onChange: (value: T) => void;
  options: readonly SegmentedControlOption<T>[];
  size?: SegmentedControlSize;
  stretch?: boolean;
  value: T;
}

const KEY_DELTAS: Readonly<Record<string, number>> = {
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -1,
};

const sizeStyles: Record<SegmentedControlSize, string> = {
  icon: cn("size-7.5"),
  md: cn("h-8.5 px-3.5 text-sm font-medium"),
  sm: cn("h-7.5 px-3 text-sm font-medium"),
};

export function SegmentedControl<T extends string>({
  "aria-label": ariaLabel,
  className,
  disabled = false,
  onChange,
  options,
  size = "sm",
  stretch = false,
  value,
}: Readonly<SegmentedControlProps<T>>) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const indicatorRef = useRef<HTMLSpanElement | null>(null);
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );

  useSlidingIndicator(trackRef, indicatorRef, '[aria-checked="true"]', value);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const delta = KEY_DELTAS[event.key];

    if (delta === undefined || disabled) {
      return;
    }

    event.preventDefault();

    const nextIndex = (selectedIndex + delta + options.length) % options.length;
    const next = options[nextIndex];

    if (next === undefined) {
      return;
    }

    onChange(next.value);
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]')[nextIndex]?.focus();
  };

  return (
    <div
      aria-label={ariaLabel}
      className={cn(
        "relative inline-flex items-center gap-0.5 rounded-note bg-track p-0.75",
        stretch ? "flex w-full" : null,
        className,
      )}
      onKeyDown={handleKeyDown}
      ref={trackRef}
      role="radiogroup"
    >
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute top-0 left-0 rounded-control-sm bg-segment shadow-segment",
          "data-placed:transition-[translate,width,height] data-placed:duration-260 data-placed:ease-travel",
        )}
        ref={indicatorRef}
      />
      {options.map((option, index) => {
        const checked = option.value === value;

        return (
          <button
            aria-checked={checked}
            aria-label={option["aria-label"]}
            className={cn(
              "flex cursor-pointer items-center justify-center gap-2 rounded-control-sm whitespace-nowrap",
              "transition-colors duration-150 ease-quick",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
              "disabled:pointer-events-none disabled:opacity-45",
              touchTarget,
              sizeStyles[size],
              stretch ? "min-w-0 flex-1 px-2" : null,
              checked ? "text-fg" : "text-fg-soft hover:text-fg",
            )}
            disabled={disabled}
            key={option.value}
            onClick={() => {
              if (!checked) {
                onChange(option.value);
              }
            }}
            role="radio"
            tabIndex={index === selectedIndex ? 0 : -1}
            type="button"
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
