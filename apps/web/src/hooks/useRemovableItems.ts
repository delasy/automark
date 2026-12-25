"use client";

import { type RefObject, useRef } from "react";

interface UseRemovableItemsOptions {
  count: number;
  onLastRemoved: () => void;
  onRemove: (index: number) => void;
}

interface RemovableItems {
  listRef: RefObject<HTMLUListElement | null>;
  remove: (index: number) => void;
}

export function useRemovableItems({
  count,
  onLastRemoved,
  onRemove,
}: UseRemovableItemsOptions): RemovableItems {
  const listRef = useRef<HTMLUListElement>(null);

  const remove = (index: number) => {
    if (index === count - 1) {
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

  return { listRef, remove };
}
