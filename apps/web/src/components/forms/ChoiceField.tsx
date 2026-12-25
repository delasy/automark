"use client";

import { PlusIcon } from "@heroicons/react/24/outline";
import { Button, Text, ToggleChip } from "@huglead/ui";
import { useId, useMemo, useRef, useState } from "react";
import { useCombobox, useComboboxPopup } from "../../hooks/useCombobox";
import { withChoice } from "../../lib/choices";
import type { ComboboxGrouping } from "../combobox/ComboboxGroupedList";
import { ComboboxMatch } from "../combobox/ComboboxMatch";
import { ComboboxResults } from "../combobox/ComboboxResults";
import { LabeledGroup } from "./LabeledGroup";
import { ReadOnlyValues } from "./ReadOnlyValues";
import { ValueChips } from "./ValueChips";

const POPUP_MIN_WIDTH = 288;

interface ChoiceFieldProps<Choice extends string> {
  addLabel: string;
  allLabel: string;
  chosen: readonly Choice[];
  grouping?: ComboboxGrouping<Choice>;
  label: string;
  match?: (choice: Choice, needle: string) => boolean;
  maxItems: number;
  onChange: (chosen: Choice[]) => void;
  options: readonly Choice[];
  readOnly?: boolean;
  searchLabel: string;
}

function choiceValue(choice: string): string {
  return choice;
}

function includesText(choice: string, needle: string): boolean {
  return choice.toLowerCase().includes(needle);
}

export function ChoiceField<Choice extends string>({
  addLabel,
  allLabel,
  chosen,
  grouping,
  label,
  match = includesText,
  maxItems,
  onChange,
  options,
  readOnly = false,
  searchLabel,
}: Readonly<ChoiceFieldProps<Choice>>) {
  const fullNoteId = useId();
  const allRef = useRef<HTMLButtonElement>(null);
  const [notice, setNotice] = useState("");
  const isFull = chosen.length >= maxItems;
  const open = useMemo(() => {
    const taken = new Set(chosen);
    return options.filter((option) => !taken.has(option));
  }, [chosen, options]);

  const popup = useComboboxPopup({
    minWidth: POPUP_MIN_WIDTH,
    onChange: (added) => {
      setNotice(`Added ${added}`);
      onChange(withChoice(options, chosen, added));
    },
  });
  const combobox = useCombobox({
    getValue: choiceValue,
    items: open,
    match,
    onSelect: popup.select,
    open: popup.open,
    query: popup.query,
  });

  const handleRemove = (index: number) => {
    setNotice(`Removed ${chosen[index] ?? ""}`);
    onChange(chosen.toSpliced(index, 1));
  };

  if (readOnly) {
    return <ReadOnlyValues label={label} values={chosen.length === 0 ? [allLabel] : chosen} />;
  }

  return (
    <LabeledGroup label={label}>
      <ValueChips
        after={
          <Button
            aria-describedby={isFull ? fullNoteId : undefined}
            aria-expanded={popup.open}
            aria-haspopup="listbox"
            onClick={isFull ? undefined : popup.toggle}
            ref={popup.triggerRef}
            size="sm"
            softDisabled={isFull}
            variant="plain"
          >
            <PlusIcon />
            {addLabel}
          </Button>
        }
        before={
          <ToggleChip onClick={() => onChange([])} pressed={chosen.length === 0} ref={allRef}>
            {allLabel}
          </ToggleChip>
        }
        onLastRemoved={() => allRef.current?.focus()}
        onRemove={handleRemove}
        values={chosen}
      />
      <ComboboxResults
        combobox={combobox}
        getValue={choiceValue}
        grouping={grouping}
        popup={popup}
        renderOption={(choice, query) => (
          <span className="min-w-0 wrap-break-word">
            <ComboboxMatch query={query} text={choice} />
          </span>
        )}
        searchLabel={searchLabel}
        searchPlaceholder={`${searchLabel}\u2026`}
      />
      {isFull ? (
        <Text className="text-dense/4.5 text-fg-muted" id={fullNoteId}>
          {maxItems} is the most you can add. Remove one to add another.
        </Text>
      ) : null}
      <Text className="sr-only" role="status">
        {notice}
      </Text>
    </LabeledGroup>
  );
}
