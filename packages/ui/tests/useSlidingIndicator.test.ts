import { act, createElement, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { useSlidingIndicator } from "../src/hooks/useSlidingIndicator.js";

interface ProbeProps {
  active: string | null;
}

interface Mounted {
  container: HTMLElement;
  render: (active: string | null) => Promise<void>;
}

const ITEMS = ["one", "two"];

const roots: Root[] = [];

function Probe({ active }: Readonly<ProbeProps>) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const indicatorRef = useRef<HTMLSpanElement | null>(null);
  useSlidingIndicator(containerRef, indicatorRef, '[aria-current="page"]', active);

  return createElement(
    "div",
    { ref: containerRef },
    createElement("span", { "data-testid": "indicator", ref: indicatorRef }),
    ...ITEMS.map((item) =>
      createElement("a", { "aria-current": item === active ? "page" : undefined, key: item }),
    ),
  );
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    window.requestAnimationFrame(() => resolve());
  });
}

function mount(): Mounted {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  roots.push(root);

  return {
    container,
    render: async (active) => {
      act(() => root.render(createElement(Probe, { active })));
      await act(nextFrame);
    },
  };
}

function indicatorOf(container: HTMLElement): HTMLElement {
  const indicator = container.querySelector<HTMLElement>('[data-testid="indicator"]');

  if (indicator === null) {
    throw new Error("indicator not rendered");
  }

  return indicator;
}

beforeAll(() => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
});

afterEach(() => {
  act(() => roots.splice(0).forEach((root) => root.unmount()));
  document.body.replaceChildren();
});

describe("useSlidingIndicator", () => {
  it("hides the indicator and forgets its placement once no item is active", async () => {
    const probe = mount();
    await probe.render("one");
    await probe.render("two");
    expect(indicatorOf(probe.container).hasAttribute("data-placed")).toBe(true);

    await probe.render(null);

    const indicator = indicatorOf(probe.container);
    expect(indicator.style.visibility).toBe("hidden");
    expect(indicator.hasAttribute("data-placed")).toBe(false);
  });
});
