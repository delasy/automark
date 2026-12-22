import fc from "fast-check";
import { act, createElement, useSyncExternalStore } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Tabs, TabsList, TabsPanel, TabsTab } from "../src/components/Tabs.js";

type SwitchBy = "click" | "value";

interface Selection {
  read: () => string;
  set: (value: string) => void;
  subscribe: (listener: () => void) => () => void;
}

interface Switch {
  by: SwitchBy;
  runFrames: boolean;
  to: number;
}

interface TabSetCase {
  initial: number;
  labels: string[];
  switches: Switch[];
}

interface TabSetProps {
  labels: string[];
  selection: Selection;
}

interface Mounted {
  container: HTMLElement;
  root: Root;
}

const LABELS = ["Overview", "Members", "Billing", "Security", "Settings", "Usage"];

const SWITCH_BACK_BEFORE_FRAMES: TabSetCase = {
  initial: 0,
  labels: LABELS.slice(0, 3),
  switches: [
    { by: "click", runFrames: false, to: 1 },
    { by: "value", runFrames: false, to: 0 },
    { by: "click", runFrames: true, to: 2 },
  ],
};

const frames: FrameRequestCallback[] = [];

function selectionOf(initial: string): Selection {
  const listeners = new Set<() => void>();
  let value = initial;

  return {
    read: () => value,
    set: (next) => {
      value = next;
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

function TabSet({ labels, selection }: Readonly<TabSetProps>) {
  const value = useSyncExternalStore(selection.subscribe, selection.read);

  return createElement(
    Tabs,
    { onValueChange: (next: string) => selection.set(next), value },
    createElement(
      TabsList,
      null,
      ...labels.map((label) => createElement(TabsTab, { key: label, value: label }, label)),
    ),
    ...labels.map((label) =>
      createElement(TabsPanel, { key: label, value: label }, `${label} settings`),
    ),
  );
}

function holdFrame(callback: FrameRequestCallback): number {
  frames.push(callback);

  return frames.length;
}

function releaseFrames(): Promise<void> {
  return Promise.resolve().then(() => {
    frames.splice(0).forEach((frame) => frame(performance.now()));
  });
}

async function runFrames(): Promise<void> {
  do {
    await act(releaseFrames);
  } while (frames.length > 0);
}

function mount(labels: string[], selection: Selection): Mounted {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(createElement(TabSet, { labels, selection })));

  return { container, root };
}

function unmount({ container, root }: Mounted): void {
  act(() => root.unmount());
  container.remove();
}

function panelsIn(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>('[role="tabpanel"]')];
}

function panelOf(container: HTMLElement, label: string): HTMLElement | undefined {
  return panelsIn(container).find((panel) => panel.textContent === `${label} settings`);
}

function tabIn(container: HTMLElement, label: string): HTMLElement {
  const tab = [...container.querySelectorAll<HTMLElement>('[role="tab"]')].find(
    (candidate) => candidate.textContent === label,
  );

  if (tab === undefined) {
    throw new Error(`no ${label} tab rendered`);
  }

  return tab;
}

function switchTo(container: HTMLElement, selection: Selection, by: SwitchBy, label: string) {
  if (by === "click") {
    act(() => tabIn(container, label).click());
  } else {
    act(() => selection.set(label));
  }
}

function expectOnlySelectedPanelShown(container: HTMLElement, selected: string): void {
  const selectedTab = tabIn(container, selected);
  const shown = panelsIn(container).filter((panel) => !panel.hasAttribute("hidden"));

  expect(selectedTab.getAttribute("aria-selected")).toBe("true");
  expect(shown.map((panel) => panel.textContent)).toEqual([`${selected} settings`]);
  expect(shown.map((panel) => panel.getAttribute("aria-labelledby"))).toEqual([selectedTab.id]);
}

const tabSet = fc.integer({ max: LABELS.length, min: 2 }).chain<TabSetCase>((count) =>
  fc.record({
    initial: fc.nat({ max: count - 1 }),
    labels: fc.constant(LABELS.slice(0, count)),
    switches: fc.array(
      fc.record({
        by: fc.constantFrom<SwitchBy>("click", "value"),
        runFrames: fc.boolean(),
        to: fc.nat({ max: count - 1 }),
      }),
      { maxLength: 8, minLength: 1 },
    ),
  }),
);

beforeAll(() => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
});

beforeEach(() => {
  vi.stubGlobal("requestAnimationFrame", holdFrame);
});

afterEach(async () => {
  await runFrames();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe("TabsPanel", () => {
  it("shows only the selected tab's panel from the render that switches tabs, and hides the left panel until it unmounts", async () => {
    await fc.assert(
      fc.asyncProperty(tabSet, async ({ initial, labels, switches }) => {
        let selected = labels[initial] ?? "";
        const selection = selectionOf(selected);
        const mounted = mount(labels, selection);

        try {
          for (const step of switches) {
            const left = selected;
            selected = labels[step.to] ?? left;
            switchTo(mounted.container, selection, step.by, selected);

            expectOnlySelectedPanelShown(mounted.container, selected);

            if (left !== selected) {
              expect(panelOf(mounted.container, left)?.hasAttribute("hidden")).toBe(true);
            }

            if (step.runFrames) {
              await runFrames();
              expect(panelsIn(mounted.container).map((panel) => panel.textContent)).toEqual([
                `${selected} settings`,
              ]);
            }
          }
        } finally {
          unmount(mounted);
        }
      }),
      { examples: [[SWITCH_BACK_BEFORE_FRAMES]], numRuns: 40 },
    );
  });
});
