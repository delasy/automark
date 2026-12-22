"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

const TRUNCATES_SELECTOR = "[data-truncates]";

export interface TruncatedText<T extends HTMLElement> {
  ref: RefObject<T | null>;
  truncated: boolean;
}

type ResizeCallback = () => void;

const resizeCallbacks = new WeakMap<Element, ResizeCallback>();
let sharedResizeObserver: ResizeObserver | null = null;

function notifyResized(entries: readonly ResizeObserverEntry[]): void {
  for (const entry of entries) {
    resizeCallbacks.get(entry.target)?.();
  }
}

function observeResize(element: Element, callback: ResizeCallback): () => void {
  sharedResizeObserver ??= new ResizeObserver(notifyResized);
  const observer = sharedResizeObserver;

  resizeCallbacks.set(element, callback);
  observer.observe(element);

  return () => {
    resizeCallbacks.delete(element);
    observer.unobserve(element);
  };
}

function isTruncated(element: Element): boolean {
  return element.getAttribute("data-truncates") === "lines"
    ? element.scrollHeight > element.clientHeight
    : element.scrollWidth > element.clientWidth;
}

export function hasTruncatedText(container: Element): boolean {
  if (container.matches(TRUNCATES_SELECTOR)) {
    return isTruncated(container);
  }

  return Array.from(container.querySelectorAll(TRUNCATES_SELECTOR)).some(isTruncated);
}

export function useTruncatedText<T extends HTMLElement>(
  text: string,
  frozen = false,
): TruncatedText<T> {
  const ref = useRef<T>(null);
  const [truncated, setTruncated] = useState(false);

  useEffect(() => {
    const container = ref.current;

    if (container === null || frozen) {
      return undefined;
    }

    return observeResize(container, () => setTruncated(hasTruncatedText(container)));
  }, [frozen, text]);

  return { ref, truncated };
}
