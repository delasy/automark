"use client";

import { ChevronUpDownIcon } from "@heroicons/react/24/outline";
import { cn } from "@huglead/ui";
import type { ReactNode } from "react";
import type { UseComboboxPopupResult, UseComboboxResult } from "../../hooks/useCombobox";
import {
  ComboboxGroupedList,
  type ComboboxEntry,
  type ComboboxGrouping,
} from "./ComboboxGroupedList";
import { ComboboxOption } from "./ComboboxOption";
import { ComboboxPopup } from "./ComboboxPopup";

export type ComboboxSize = "md" | "roomy";

const sizeStyles: Readonly<Record<ComboboxSize, string>> = {
  md: cn("min-h-10 text-sm/5 max-sm:min-h-11 max-sm:text-row"),
  roomy: cn("min-h-10.5 text-row/5 max-sm:min-h-11"),
};

function hasGroupErrors<T>(grouping: ComboboxGrouping<T> | undefined): boolean {
  return grouping?.groups.some((group) => group.error !== null) ?? false;
}

interface ComboboxShellProps<T> {
  ariaLabel: string;
  combobox: UseComboboxResult<T>;
  disabled?: boolean;
  errorId?: string;
  getValue: (item: T) => string;
  grouping?: ComboboxGrouping<T>;
  id?: string;
  invalid?: boolean;
  popup: UseComboboxPopupResult;
  renderOption: (item: T, query: string) => ReactNode;
  searchLabel: string;
  searchPlaceholder: string;
  size?: ComboboxSize;
  triggerContent: ReactNode;
  value: string;
}

export function ComboboxShell<T>({
  ariaLabel,
  combobox,
  disabled,
  errorId,
  getValue,
  grouping,
  id,
  invalid,
  popup,
  renderOption,
  searchLabel,
  searchPlaceholder,
  size = "md",
  triggerContent,
  value,
}: Readonly<ComboboxShellProps<T>>) {
  const entries = combobox.results.map((item, index) => ({ index, item }));

  const renderEntry = ({ index, item }: ComboboxEntry<T>) => {
    const itemValue = getValue(item);

    return (
      <ComboboxOption
        highlighted={index === combobox.highlight}
        key={itemValue}
        onHighlight={() => combobox.setHighlight(index)}
        onSelect={() => popup.select(itemValue)}
        selected={itemValue === value}
      >
        {renderOption(item, popup.query)}
      </ComboboxOption>
    );
  };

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

      {popup.open && popup.coords !== null ? (
        <ComboboxPopup
          coords={popup.coords}
          hasResults={combobox.results.length > 0 || hasGroupErrors(grouping)}
          inputRef={combobox.inputRef}
          onKeyDown={combobox.onKeyDown}
          onQueryChange={popup.setQuery}
          popupRef={popup.popupRef}
          query={popup.query}
          searchLabel={searchLabel}
          searchPlaceholder={searchPlaceholder}
        >
          {grouping === undefined ? (
            entries.map(renderEntry)
          ) : (
            <ComboboxGroupedList entries={entries} grouping={grouping} renderEntry={renderEntry} />
          )}
        </ComboboxPopup>
      ) : null}
    </div>
  );
}
