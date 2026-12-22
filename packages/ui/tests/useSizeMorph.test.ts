import { act, createElement, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { useSizeMorph } from "../src/hooks/useSizeMorph.js";

interface ProbeProps {
  morphKey: string;
}

interface Box {
  natural: number;
  reached: number;
}

interface MidMorph {
  box: Box;
  node: HTMLElement;
  render: (morphKey: string) => void;
  unmount: () => void;
}

const roots: Root[] = [];

function Probe({ morphKey }: Readonly<ProbeProps>) {
  const ref = useRef<HTMLDivElement | null>(null);
  useSizeMorph(ref, morphKey, "height");

  return createElement("div", { ref });
}

function ignoreCancelAbort(error: unknown): void {
  if (!(error instanceof DOMException && error.name === "AbortError")) {
    throw error;
  }
}

function handleCancelRejections(container: HTMLElement): void {
  container.firstElementChild
    ?.getAnimations()
    .forEach((animation) => void animation.finished.catch(ignoreCancelAbort));
}

function isMorphing(node: HTMLElement): boolean {
  return node.getAnimations().some((animation) => animation.playState === "running");
}

function morphHeights(node: HTMLElement): unknown[] {
  return node
    .getAnimations()
    .flatMap((animation) =>
      animation.effect instanceof KeyframeEffect ? animation.effect.getKeyframes() : [],
    )
    .map((keyframe) => keyframe.height);
}

function startMidMorph(): MidMorph {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  roots.push(root);
  const render = (morphKey: string): void => {
    act(() => root.render(createElement(Probe, { morphKey })));
    handleCancelRejections(container);
  };

  render("a");
  const node = container.firstElementChild;

  if (!(node instanceof HTMLElement)) {
    throw new Error("Probe rendered no element");
  }

  const box: Box = { natural: 100, reached: 100 };
  Object.defineProperty(node, "offsetHeight", {
    get: () => (isMorphing(node) ? box.reached : box.natural),
  });
  render("b");
  box.natural = 200;
  render("c");

  return {
    box,
    node,
    render,
    unmount: () => {
      roots.splice(roots.indexOf(root), 1);
      act(() => root.unmount());
    },
  };
}

beforeAll(() => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
});

afterEach(() => {
  roots.splice(0).forEach((root) => act(() => root.unmount()));
  document.body.replaceChildren();
});

describe("useSizeMorph", () => {
  it("cancels a running morph and unclips the node when it unmounts mid-morph", () => {
    const { node, unmount } = startMidMorph();

    expect(isMorphing(node)).toBe(true);
    expect(node.style.getPropertyValue("overflow-y")).toBe("clip");

    unmount();

    expect(node.getAnimations()).toEqual([]);
    expect(node.style.getPropertyValue("overflow-y")).toBe("");
  });

  it("restarts a morph from the size the running one reached when the key changes mid-morph", () => {
    const { box, node, render } = startMidMorph();

    box.reached = 140;
    box.natural = 300;
    render("d");

    expect(morphHeights(node)).toEqual(["140px", "300px"]);
    expect(node.style.getPropertyValue("overflow-y")).toBe("clip");
  });
});
