"use client";

import { type RefObject, useLayoutEffect, useRef } from "react";

export type IndicatorShape = "box" | "underline";

type Apply = () => HTMLElement | null;
type Measure = () => Apply;

function measurer(
  container: HTMLElement,
  indicator: HTMLElement,
  activeSelector: string,
  shape: IndicatorShape,
): Measure {
  return () => {
    const active = container.querySelector<HTMLElement>(activeSelector);

    if (active === null) {
      return () => {
        indicator.style.visibility = "hidden";
        indicator.removeAttribute("data-placed");
        return null;
      };
    }

    const { offsetHeight, offsetLeft, offsetTop, offsetWidth } = active;

    return () => {
      indicator.style.visibility = "";
      indicator.style.width = `${offsetWidth}px`;

      if (shape === "box") {
        indicator.style.height = `${offsetHeight}px`;
        indicator.style.translate = `${offsetLeft}px ${offsetTop}px`;
      } else {
        indicator.style.translate = `${offsetLeft}px 0`;
      }

      return indicator.hasAttribute("data-placed") ? null : indicator;
    };
  };
}

function placeAll(measures: Iterable<Measure>): void {
  const applies = Array.from(measures, (measure) => measure());
  const unplaced = applies.flatMap((apply) => {
    const indicator = apply();
    return indicator === null ? [] : [indicator];
  });
  const [first] = unplaced;

  if (first === undefined) {
    return;
  }

  first.getBoundingClientRect();
  unplaced.forEach((indicator) => indicator.setAttribute("data-placed", ""));
}

const queued = new Set<Measure>();
let frame: number | null = null;

function schedule(measure: Measure): void {
  queued.add(measure);

  frame ??= window.requestAnimationFrame(() => {
    frame = null;
    const measures = [...queued];
    queued.clear();
    placeAll(measures);
  });
}

const observed = new Map<Element, Set<Measure>>();
let observer: ResizeObserver | null = null;

function observe(container: HTMLElement, measure: Measure): () => void {
  observer ??= new ResizeObserver((entries) => {
    placeAll(new Set(entries.flatMap((entry) => [...(observed.get(entry.target) ?? [])])));
  });

  const measures = observed.get(container) ?? new Set<Measure>();
  observed.set(container, measures);
  measures.add(measure);
  observer.unobserve(container);
  observer.observe(container);

  return () => {
    measures.delete(measure);
    queued.delete(measure);

    if (measures.size === 0) {
      observed.delete(container);
      observer?.unobserve(container);
    }
  };
}

export function useSlidingIndicator(
  containerRef: RefObject<HTMLElement | null>,
  indicatorRef: RefObject<HTMLElement | null>,
  activeSelector: string,
  activeKey: unknown,
  shape: IndicatorShape = "box",
): void {
  const measureRef = useRef<Measure | null>(null);
  const keyRef = useRef(activeKey);

  useLayoutEffect(() => {
    const container = containerRef.current;
    const indicator = indicatorRef.current;

    if (container === null || indicator === null) {
      return;
    }

    const measure = measurer(container, indicator, activeSelector, shape);
    measureRef.current = measure;
    const stop = observe(container, measure);

    return () => {
      measureRef.current = null;
      stop();
    };
  }, [activeSelector, containerRef, indicatorRef, shape]);

  useLayoutEffect(() => {
    if (Object.is(keyRef.current, activeKey)) {
      return;
    }

    keyRef.current = activeKey;

    if (measureRef.current !== null) {
      schedule(measureRef.current);
    }
  }, [activeKey]);
}
