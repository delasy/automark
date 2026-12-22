"use client";

import { cn } from "@automark/ui";
import { ChevronUpDownIcon } from "@heroicons/react/24/outline";
import type { ReactNode } from "react";
import type { UseComboboxPopupResult, UseComboboxResult } from "../../hooks/useCombobox";
import {
  ComboboxGroupedList,
  type ComboboxEntry,
  type ComboboxGrouping,
} from "./ComboboxGroupedList";
import { ComboboxOption } from "./ComboboxOption";
import { ComboboxPopup } from "./ComboboxPopup";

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
          "inline-flex min-h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-md",
          "py-1.5 pr-2 pl-3 text-sm text-fg inset-ring outline-none",
          "transition-[background-color,box-shadow,opacity] duration-150 ease-quick",
          "disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-bg-control",
          popup.open ? "bg-bg-control-hover" : "bg-bg-control hover:bg-bg-control-hover",
          invalid === true
            ? "inset-ring-danger focus-visible:shadow-focus-danger"
            : "inset-ring-border-strong focus-visible:shadow-focus focus-visible:inset-ring-accent",
        )}
        disabled={disabled}
        id={id}
        onClick={popup.toggle}
        ref={popup.triggerRef}
        type="button"
      >
        {triggerContent}
        <ChevronUpDownIcon className="size-4 shrink-0 text-fg-subtle" />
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
