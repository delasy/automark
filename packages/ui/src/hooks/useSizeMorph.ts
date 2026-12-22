"use client";

import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";
import { EASE_TRAVEL, prefersReducedMotion } from "../motion.js";

export type MorphAxis = "height" | "width";

export const SIZE_MORPH_MS = 240;

const CLIP_PROPERTY = { height: "overflow-y", width: "overflow-x" } as const;

function axisSize(node: HTMLElement, axis: MorphAxis): number {
  return axis === "width" ? node.offsetWidth : node.offsetHeight;
}

export function useSizeMorph(
  ref: RefObject<HTMLElement | null>,
  key: number | string,
  axis: MorphAxis,
): void {
  const sizeRef = useRef<number | null>(null);
  const keyRef = useRef(key);

  useEffect(() => {
    const node = ref.current;

    if (node === null) {
      return;
    }

    const observer = new ResizeObserver((entries) => {
      const size = entries.at(-1)?.borderBoxSize[0];

      if (size !== undefined) {
        sizeRef.current = axis === "width" ? size.inlineSize : size.blockSize;
      }
    });
    observer.observe(node);

    return () => observer.disconnect();
  }, [axis, ref]);

  useLayoutEffect(() => {
    const node = ref.current;

    if (node === null || key === keyRef.current) {
      return;
    }

    keyRef.current = key;
    const from = sizeRef.current;
    const to = axisSize(node, axis);
    sizeRef.current = to;

    if (from === null || Math.abs(to - from) <= 0.5 || prefersReducedMotion()) {
      return;
    }

    const clipProperty = CLIP_PROPERTY[axis];
    const unclip = (): void => {
      node.style.removeProperty(clipProperty);
    };
    const animation = node.animate([{ [axis]: `${from}px` }, { [axis]: `${to}px` }], {
      duration: SIZE_MORPH_MS,
      easing: EASE_TRAVEL,
    });
    node.style.setProperty(clipProperty, "clip");
    animation.addEventListener("finish", unclip);

    return () => {
      animation.removeEventListener("finish", unclip);

      if (animation.playState === "running") {
        sizeRef.current = axisSize(node, axis);
        animation.cancel();
      }

      unclip();
    };
  }, [axis, key, ref]);
}
