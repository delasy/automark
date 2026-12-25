"use client";

import { isTopmostOverlay, registerOverlay } from "@huglead/ui";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
  type SetStateAction,
} from "react";

export interface ComboboxCoords {
  above: boolean;
  left: number;
  listMaxHeight: number;
  offset: number;
  width: number;
}

const POPUP_GAP = 8;
const VIEWPORT_MARGIN = 8;
const SEARCH_ROW_HEIGHT = 50;
const MIN_LIST_HEIGHT = 96;
const MAX_LIST_HEIGHT = 240;

interface UseComboboxPopupParams {
  minWidth?: number;
  onBlur?: () => void;
  onChange: (value: string) => void;
  onOpenChange?: (open: boolean) => void;
}

export interface UseComboboxPopupResult {
  coords: ComboboxCoords | null;
  open: boolean;
  popupRef: RefObject<HTMLDivElement | null>;
  query: string;
  select: (value: string) => void;
  setQuery: Dispatch<SetStateAction<string>>;
  toggle: () => void;
  triggerRef: RefObject<HTMLButtonElement | null>;
}

function measurePopup(rect: DOMRect, minWidth: number): ComboboxCoords {
  const spaceBelow = window.innerHeight - rect.bottom - POPUP_GAP - VIEWPORT_MARGIN;
  const spaceAbove = rect.top - POPUP_GAP - VIEWPORT_MARGIN;
  const above = spaceBelow < MIN_LIST_HEIGHT + SEARCH_ROW_HEIGHT && spaceAbove > spaceBelow;
  const available = above ? spaceAbove : spaceBelow;
  const width = Math.max(rect.width, Math.min(minWidth, window.innerWidth - 2 * VIEWPORT_MARGIN));
  const left =
    width === rect.width
      ? rect.left
      : Math.max(VIEWPORT_MARGIN, Math.min(rect.left, window.innerWidth - VIEWPORT_MARGIN - width));

  return {
    above,
    left,
    listMaxHeight: Math.max(
      MIN_LIST_HEIGHT,
      Math.min(MAX_LIST_HEIGHT, available - SEARCH_ROW_HEIGHT),
    ),
    offset: above ? window.innerHeight - rect.top + POPUP_GAP : rect.bottom + POPUP_GAP,
    width,
  };
}

function sameCoords(a: ComboboxCoords | null, b: ComboboxCoords): boolean {
  return (
    a !== null &&
    a.above === b.above &&
    a.left === b.left &&
    a.listMaxHeight === b.listMaxHeight &&
    a.offset === b.offset &&
    a.width === b.width
  );
}

export function useComboboxPopup({
  minWidth = 0,
  onBlur,
  onChange,
  onOpenChange,
}: UseComboboxPopupParams): UseComboboxPopupResult {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [coords, setCoords] = useState<ComboboxCoords | null>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const close = useEffectEvent(() => {
    setOpen(false);
    setQuery("");
    onBlur?.();
  });

  const reportOpen = useEffectEvent((next: boolean) => {
    onOpenChange?.(next);
  });

  useEffect(() => {
    if (!open) {
      return;
    }

    const token = Symbol("combobox");
    const unregister = registerOverlay(token, "popover");
    reportOpen(true);

    const onPointerDown = (event: MouseEvent) => {
      const target = event.target;

      if (
        target instanceof Node &&
        (triggerRef.current?.contains(target) === true ||
          popupRef.current?.contains(target) === true)
      ) {
        return;
      }

      close();
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !isTopmostOverlay(token)) {
        return;
      }

      if (event.key === "Escape") {
        event.preventDefault();
      } else if (event.key !== "Tab") {
        return;
      }

      triggerRef.current?.focus();
      close();
    };

    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
      unregister();
      reportOpen(false);
    };
  }, [open]);

  const updateCoords = useCallback(() => {
    const trigger = triggerRef.current;

    if (trigger === null) {
      return;
    }

    const next = measurePopup(trigger.getBoundingClientRect(), minWidth);
    setCoords((previous) => (sameCoords(previous, next) ? previous : next));
  }, [minWidth]);

  useEffect(() => {
    if (!open) {
      return;
    }

    updateCoords();
    window.addEventListener("resize", updateCoords);
    window.addEventListener("scroll", updateCoords, { capture: true, passive: true });

    return () => {
      window.removeEventListener("resize", updateCoords);
      window.removeEventListener("scroll", updateCoords, { capture: true });
    };
  }, [open, updateCoords]);

  const select = useCallback(
    (value: string) => {
      triggerRef.current?.focus();
      onChange(value);
      setOpen(false);
      setQuery("");
      onBlur?.();
    },
    [onBlur, onChange],
  );

  const toggle = useCallback(() => {
    updateCoords();
    setOpen((previous) => !previous);
  }, [updateCoords]);

  return { coords, open, popupRef, query, select, setQuery, toggle, triggerRef };
}

interface UseComboboxParams<T> {
  getValue: (item: T) => string;
  items: readonly T[];
  match: (item: T, needle: string) => boolean;
  onSelect: (value: string) => void;
  open: boolean;
  query: string;
}

export interface UseComboboxResult<T> {
  highlight: number;
  inputRef: RefObject<HTMLInputElement | null>;
  listId: string;
  onKeyDown: (event: ReactKeyboardEvent<HTMLInputElement>) => void;
  results: readonly T[];
  setHighlight: Dispatch<SetStateAction<number>>;
}

export function comboboxOptionId(listId: string, index: number): string {
  return `${listId}-${String(index)}`;
}

export function useCombobox<T>({
  getValue,
  items,
  match,
  onSelect,
  open,
  query,
}: UseComboboxParams<T>): UseComboboxResult<T> {
  const [highlight, setHighlight] = useState(0);
  const [shown, setShown] = useState({ open, query });
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  if (shown.open !== open || shown.query !== query) {
    setShown({ open, query });
    setHighlight(0);
  }

  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();

    if (needle === "") {
      return items;
    }

    return items.filter((item) => match(item, needle));
  }, [items, match, query]);

  useEffect(() => {
    if (open) {
      inputRef.current?.focus();
    }
  }, [open]);

  const highlightNearest = (index: number) => {
    const next = Math.max(0, Math.min(index, results.length - 1));
    setHighlight(next);
    document.getElementById(comboboxOptionId(listId, next))?.scrollIntoView({ block: "nearest" });
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      highlightNearest(highlight + 1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      highlightNearest(highlight - 1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const item = results[highlight];

      if (item !== undefined) {
        onSelect(getValue(item));
      }
    }
  };

  return { highlight, inputRef, listId, onKeyDown, results, setHighlight };
}
