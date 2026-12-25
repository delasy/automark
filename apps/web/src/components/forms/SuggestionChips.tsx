"use client";

import { PlusIcon } from "@heroicons/react/24/outline";
import { Button } from "@huglead/ui";
import { useRef, type ReactNode } from "react";

interface SuggestionChipsProps {
  after?: ReactNode;
  onAdd: (value: string) => void;
  onLastAdded: () => void;
  values: readonly string[];
}

export function SuggestionChips({
  after,
  onAdd,
  onLastAdded,
  values,
}: Readonly<SuggestionChipsProps>) {
  const listRef = useRef<HTMLUListElement>(null);

  const handleAdd = (value: string, index: number) => {
    const buttons = listRef.current?.querySelectorAll<HTMLButtonElement>("[data-suggestion]");
    const neighbor = buttons?.[index + 1] ?? buttons?.[index - 1];

    if (neighbor === undefined) {
      onLastAdded();
    } else {
      neighbor.focus({ preventScroll: true });
    }

    onAdd(value);
  };

  return (
    <ul className="flex flex-wrap gap-2" ref={listRef}>
      {values.map((value, index) => (
        <li className="max-w-full min-w-0" key={value}>
          <Button
            aria-label={`Add ${value}`}
            className="h-auto min-h-8.5 max-w-full shrink py-1.5 text-left whitespace-normal pointer-coarse:min-h-10"
            color="neutral"
            data-suggestion=""
            onClick={() => handleAdd(value, index)}
            size="sm"
            variant="outline"
          >
            <PlusIcon />
            <span className="min-w-0 wrap-anywhere">{value}</span>
          </Button>
        </li>
      ))}
      {after === undefined ? null : <li>{after}</li>}
    </ul>
  );
}
