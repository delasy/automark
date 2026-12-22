// @vitest-environment happy-dom
import fc from "fast-check";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { useComboboxPopup, type UseComboboxPopupResult } from "../../src/hooks/useCombobox";

const VIEWPORT_HEIGHT = 900;
const TRIGGER_TOP = 120;
const TRIGGER_HEIGHT = 36;
const EDGE_GAP = 8;

interface PopupProbeProps {
  minWidth: number;
}

interface PopupCase {
  minWidth: number;
  trigger: DOMRect;
  viewportWidth: number;
}

interface PopupBox {
  left: number;
  width: number;
}

let popup: UseComboboxPopupResult | null = null;
let triggerRect = new DOMRect();

function PopupProbe({ minWidth }: Readonly<PopupProbeProps>) {
  popup = useComboboxPopup({ minWidth, onChange: vi.fn<(value: string) => void>() });

  return createElement("button", { ref: popup.triggerRef, type: "button" });
}

function openedPopup({ minWidth, trigger, viewportWidth }: PopupCase): PopupBox | null {
  vi.stubGlobal("innerWidth", viewportWidth);
  triggerRect = trigger;
  const root = createRoot(document.createElement("div"));

  act(() => root.render(createElement(PopupProbe, { minWidth })));
  act(() => popup?.toggle());
  const coords = popup?.coords ?? null;
  act(() => root.unmount());

  return coords === null ? null : { left: coords.left, width: coords.width };
}

const popupCase = fc
  .record({
    minWidth: fc.integer({ max: 480, min: 0 }),
    viewportWidth: fc.integer({ max: 1920, min: 320 }),
  })
  .chain(({ minWidth, viewportWidth }) =>
    fc.integer({ max: viewportWidth - 2 * EDGE_GAP, min: 80 }).chain((width) =>
      fc.integer({ max: viewportWidth - EDGE_GAP - width, min: EDGE_GAP }).map((left) => ({
        minWidth,
        trigger: new DOMRect(left, TRIGGER_TOP, width, TRIGGER_HEIGHT),
        viewportWidth,
      })),
    ),
  );

beforeAll(() => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
});

beforeEach(() => {
  vi.stubGlobal("innerHeight", VIEWPORT_HEIGHT);
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(() => triggerRect);
});

afterEach(() => {
  popup = null;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("useComboboxPopup", () => {
  it("opens at least as wide as its trigger and its minimum width, inside the viewport, and lined up with a trigger already that wide", () => {
    fc.assert(
      fc.property(popupCase, (input) => {
        const { minWidth, trigger, viewportWidth } = input;
        const opened = openedPopup(input);

        expect(opened).not.toBeNull();
        const { left, width } = opened ?? { left: Number.NaN, width: Number.NaN };

        expect(width).toBeGreaterThanOrEqual(trigger.width);
        expect(width).toBeGreaterThanOrEqual(Math.min(minWidth, viewportWidth - 2 * EDGE_GAP));
        expect(left).toBeGreaterThanOrEqual(0);
        expect(left + width).toBeLessThanOrEqual(viewportWidth);

        if (trigger.width >= minWidth) {
          expect({ left, width }).toEqual({ left: trigger.left, width: trigger.width });
        } else if (trigger.left + minWidth <= viewportWidth - EDGE_GAP) {
          expect(left, "a popup with room starts at its trigger's left edge").toBe(trigger.left);
        }
      }),
    );
  });
});
