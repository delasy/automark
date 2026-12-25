"use client";

import { XMarkIcon } from "@heroicons/react/24/outline";
import { ButtonIcon, cn } from "@huglead/ui";
import { useRef, type ReactNode } from "react";

interface ValueChipsProps {
  after?: ReactNode;
  before?: ReactNode;
  onLastRemoved: () => void;
  onRemove: (index: number) => void;
  values: readonly string[];
}

export function ValueChips({
  after,
  before,
  onLastRemoved,
  onRemove,
  values,
}: Readonly<ValueChipsProps>) {
  const listRef = useRef<HTMLUListElement>(null);

  const handleRemove = (index: number) => {
    if (index === values.length - 1) {
      const buttons = listRef.current?.querySelectorAll<HTMLButtonElement>("[data-remove]");
      const previous = buttons?.[index - 1];

      if (previous === undefined) {
        onLastRemoved();
      } else {
        previous.focus();
      }
    }

    onRemove(index);
  };

  return (
    <ul className="flex flex-wrap gap-2" ref={listRef}>
      {before === undefined ? null : <li>{before}</li>}
      {values.map((value, index) => (
        <li
          className={cn(
            "flex min-h-8.5 max-w-full min-w-0 items-center gap-1 rounded-control-sm bg-accent-tint",
            "py-1.5 pr-1.75 pl-3 text-sm/5 font-medium text-accent-ink pointer-coarse:min-h-10",
          )}
          key={index}
        >
          <span className="min-w-0 wrap-anywhere">{value}</span>
          <ButtonIcon
            aria-label={`Remove ${value}`}
            className="text-accent-ink"
            data-remove=""
            onClick={() => handleRemove(index)}
            size="2xs"
          >
            <XMarkIcon className="size-3.5" strokeWidth={2} />
          </ButtonIcon>
        </li>
      ))}
      {after === undefined ? null : <li>{after}</li>}
    </ul>
  );
}
