"use client";

import { Input } from "@huglead/ui";
import {
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useCallback,
  useLayoutEffect,
  useRef,
} from "react";
import { createPortal } from "react-dom";
import type { ComboboxCoords } from "../../hooks/useCombobox";

interface ComboboxPopupProps {
  children: ReactNode;
  coords: ComboboxCoords;
  hasResults: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
  onQueryChange: (query: string) => void;
  popupRef: RefObject<HTMLDivElement | null>;
  query: string;
  searchLabel: string;
  searchPlaceholder: string;
}

function useFittedListHeight(
  listRef: RefObject<HTMLUListElement | null>,
  viewportRef: RefObject<HTMLDivElement | null>,
  maxHeight: number,
): void {
  const fit = useCallback(() => {
    const list = listRef.current;
    const viewport = viewportRef.current;

    if (list === null || viewport === null) {
      return;
    }

    viewport.style.height = `${String(Math.min(list.offsetHeight, maxHeight))}px`;
  }, [listRef, maxHeight, viewportRef]);

  useLayoutEffect(() => {
    fit();
  });

  useLayoutEffect(() => {
    const list = listRef.current;

    if (list === null) {
      return undefined;
    }

    const observer = new ResizeObserver(fit);
    observer.observe(list);
    return () => observer.disconnect();
  }, [fit, listRef]);
}

export function ComboboxPopup({
  children,
  coords,
  hasResults,
  inputRef,
  onKeyDown,
  onQueryChange,
  popupRef,
  query,
  searchLabel,
  searchPlaceholder,
}: Readonly<ComboboxPopupProps>) {
  const listRef = useRef<HTMLUListElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  useFittedListHeight(listRef, viewportRef, coords.listMaxHeight);

  if (typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <div
      className="fixed z-200 rounded-menu bg-bg-popover p-1.5 shadow-popover motion-safe:animate-popover-in"
      ref={popupRef}
      style={{
        bottom: coords.above ? coords.offset : undefined,
        left: coords.left,
        top: coords.above ? undefined : coords.offset,
        width: coords.width,
      }}
    >
      <Input
        aria-label={searchLabel}
        autoComplete="off"
        className="mb-1.5"
        onChange={(event) => onQueryChange(event.target.value)}
        onKeyDown={onKeyDown}
        placeholder={searchPlaceholder}
        ref={inputRef}
        type="text"
        value={query}
      />

      <div
        className="overflow-y-auto overscroll-contain transition-[height] duration-200 ease-travel"
        ref={viewportRef}
        style={{ maxHeight: coords.listMaxHeight }}
      >
        <ul className="flex flex-col gap-px" ref={listRef} role="listbox">
          {hasResults ? (
            children
          ) : (
            <li className="px-2.5 py-2 text-sm/5 text-fg-muted">No matches</li>
          )}
        </ul>
      </div>
    </div>,
    document.body,
  );
}
