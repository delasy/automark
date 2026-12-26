"use client";

import { type RefObject, useLayoutEffect, useRef } from "react";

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
  const removedIndex = useRef<number | null>(null);

  const removeButtonAt = (index: number) =>
    listRef.current?.querySelectorAll<HTMLButtonElement>("[data-remove]")[index];

  useLayoutEffect(() => {
    if (removedIndex.current !== null) {
      removeButtonAt(removedIndex.current)?.focus();
      removedIndex.current = null;
    }
  }, [count]);

  const remove = (index: number) => {
    if (index === count - 1) {
      const previous = removeButtonAt(index - 1);

      if (previous === undefined) {
        onLastRemoved();
      } else {
        previous.focus();
      }
    } else {
      removedIndex.current = index;
    }

    onRemove(index);
  };

  return { listRef, remove };
}
