"use client";

import type { ReactNode } from "react";
import {
  comboboxOptionId,
  type UseComboboxPopupResult,
  type UseComboboxResult,
} from "../../hooks/useCombobox";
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

export interface ComboboxResultsProps<T> {
  combobox: UseComboboxResult<T>;
  getValue: (item: T) => string;
  grouping?: ComboboxGrouping<T>;
  popup: UseComboboxPopupResult;
  renderOption: (item: T, query: string) => ReactNode;
  searchLabel: string;
  searchPlaceholder: string;
  value?: string;
}

export function ComboboxResults<T>({
  combobox,
  getValue,
  grouping,
  popup,
  renderOption,
  searchLabel,
  searchPlaceholder,
  value,
}: Readonly<ComboboxResultsProps<T>>) {
  const { highlight, inputRef, listId, onKeyDown, results, setHighlight } = combobox;
  const entries = results.map((item, index) => ({ index, item }));

  if (!popup.open || popup.coords === null) {
    return null;
  }

  const renderEntry = ({ index, item }: ComboboxEntry<T>) => {
    const itemValue = getValue(item);

    return (
      <ComboboxOption
        highlighted={index === highlight}
        id={comboboxOptionId(listId, index)}
        key={itemValue}
        onHighlight={() => setHighlight(index)}
        onSelect={() => popup.select(itemValue)}
        selected={itemValue === value}
      >
        {renderOption(item, popup.query)}
      </ComboboxOption>
    );
  };

  return (
    <ComboboxPopup
      activeOptionId={results.length === 0 ? undefined : comboboxOptionId(listId, highlight)}
      coords={popup.coords}
      hasResults={results.length > 0 || hasGroupErrors(grouping)}
      inputRef={inputRef}
      listId={listId}
      onKeyDown={onKeyDown}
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
  );
}
